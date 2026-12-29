import axios, {
  AxiosError,
  AxiosHeaders,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from "axios";

import { noteServerTime, startStopwatch } from "./serverTime";
import { currentSessionEpoch, startSessionEpoch } from "./sessionEpoch";
import { checkTimeoutMs, writeTimeoutMs } from "./writeOutcome";

declare module "axios" {
  interface AxiosRequestConfig {
    sessionRetryAttempted?: boolean;
    skipSessionRetry?: boolean;
    skipSessionRefresh?: boolean;
  }

  interface InternalAxiosRequestConfig {
    sessionRetryAttempted?: boolean;
    skipSessionRetry?: boolean;
    /** The session could not be renewed now, which does not end it. */
    sessionRenewalUnknown?: boolean;
    /** The session that asked for it. Another person may sign in meanwhile. */
    sessionEpoch?: number;
    sessionTokenVersion?: number;
    skipSessionRefresh?: boolean;
    /** How long ago it was requested. */
    elapsedMs?: () => number;
  }
}

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "/api";

let accessToken: string | null = null;
let accessTokenVersion = 0;
let sessionRefreshHandler: (() => Promise<string>) | null = null;
let sessionRefreshInFlight: Promise<string> | null = null;
let unauthorizedHandler: (() => void) | null = null;

const sessionEndpointPattern =
  /^\/?auth\/(?:csrf|login|refresh|logout)(?:[/?#]|$)/;

/**
 * Limit of each of the two requests of a renewal. The server accepts the
 * replaced token for 30 seconds (#1131), so a new attempt has to fit in there.
 */
export const sessionRenewalTimeoutMs = 10_000;
const renewalEndpointPattern = /^\/?auth\/(?:csrf|refresh)(?:[/?#]|$)/;

/** Zero, the axios default, waits forever. */
function defaultTimeout({ method = "get", url = "" }: AxiosRequestConfig) {
  if (renewalEndpointPattern.test(url)) return sessionRenewalTimeoutMs;
  return /^(?:get|head|options)$/i.test(method)
    ? checkTimeoutMs
    : writeTimeoutMs;
}

export const api = axios.create({
  baseURL: apiBaseUrl,
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true,
});

const belongsToAnotherSession = (config: InternalAxiosRequestConfig) =>
  config.sessionEpoch !== currentSessionEpoch();

/** Without a refusal the session may still be valid, only not renewed yet. */
const isRenewalUnknown = (
  config: InternalAxiosRequestConfig,
  renewalError: unknown,
) =>
  !belongsToAnotherSession(config) &&
  !(axios.isAxiosError(renewalError) && renewalError.response?.status === 401);

/** Refused here, like a 401, because the server would refuse it anyway. */
class UnsentRequestError extends AxiosError {
  constructor(config: InternalAxiosRequestConfig, renewalError?: unknown) {
    config.sessionRenewalUnknown = isRenewalUnknown(config, renewalError);
    super(
      "The request was not sent without a session.",
      AxiosError.ERR_BAD_REQUEST,
      config,
      null,
      { config, data: null, headers: {}, status: 401, statusText: "" },
    );
  }
}

api.interceptors.request.use(async (config) => {
  config.timeout ||= defaultTimeout(config);
  config.elapsedMs = startStopwatch();
  if (
    config.skipSessionRefresh ||
    sessionEndpointPattern.test(config.url ?? "")
  ) {
    return config;
  }

  config.sessionEpoch ??= currentSessionEpoch();
  if (!accessToken && sessionRefreshHandler) {
    // The token has expired. Nothing was sent yet, so nothing is repeated.
    try {
      await refreshSessionOnce();
    } catch (renewalError) {
      throw new UnsentRequestError(config, renewalError);
    }
  }
  if (belongsToAnotherSession(config)) throw new UnsentRequestError(config);
  if (!accessToken) return config;

  const headers = AxiosHeaders.from(config.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  config.headers = headers;
  config.sessionTokenVersion = accessTokenVersion;
  return config;
});

api.interceptors.response.use(
  (response) => {
    noteServerTime(response.headers, response.config.elapsedMs?.());
    return response;
  },
  async (error: unknown) => {
    if (!axios.isAxiosError(error) || error.response?.status !== 401) {
      return Promise.reject(error);
    }

    if (error instanceof UnsentRequestError) return Promise.reject(error);

    const config = error.config as InternalAxiosRequestConfig | undefined;
    const isSessionEndpoint = sessionEndpointPattern.test(config?.url ?? "");

    // It says nothing about the session of who signed in after it.
    if (config?.sessionEpoch !== undefined && belongsToAnotherSession(config)) {
      return Promise.reject(error);
    }

    if (config?.skipSessionRetry) {
      unauthorizedHandler?.();
      return Promise.reject(error);
    }

    if (
      !config ||
      config.skipSessionRefresh ||
      isSessionEndpoint ||
      !sessionRefreshHandler
    ) {
      return Promise.reject(error);
    }

    if (config.sessionRetryAttempted) {
      unauthorizedHandler?.();
      return Promise.reject(error);
    }

    config.sessionRetryAttempted = true;

    try {
      const renewedMeanwhile =
        config.sessionTokenVersion !== undefined &&
        config.sessionTokenVersion !== accessTokenVersion;
      const token =
        (renewedMeanwhile && accessToken) || (await refreshSessionOnce());
      if (belongsToAnotherSession(config)) return Promise.reject(error);
      const headers = AxiosHeaders.from(config.headers);
      headers.set("Authorization", `Bearer ${token}`);
      config.headers = headers;
      config.sessionTokenVersion = accessTokenVersion;
      return api.request(config);
    } catch (renewalError) {
      config.sessionRenewalUnknown = isRenewalUnknown(config, renewalError);
      return Promise.reject(error);
    }
  },
);

export function setApiAccessToken(token: string | null) {
  accessToken = token;
  accessTokenVersion += 1;
}

/** What was asked before belongs to who was signed in and is not sent again. */
export function resetApiSession() {
  setApiAccessToken(null);
  startSessionEpoch();
  sessionRefreshInFlight = null;
}

export function setApiSessionRefreshHandler(
  handler: (() => Promise<string>) | null,
) {
  sessionRefreshHandler = handler;
  sessionRefreshInFlight = null;
}

export function setApiUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

function refreshSessionOnce() {
  if (sessionRefreshInFlight) return sessionRefreshInFlight;
  if (!sessionRefreshHandler) {
    return Promise.reject(new Error("Session refresh is not configured."));
  }

  const request = sessionRefreshHandler().finally(() => {
    if (sessionRefreshInFlight === request) sessionRefreshInFlight = null;
  });
  sessionRefreshInFlight = request;
  return request;
}
