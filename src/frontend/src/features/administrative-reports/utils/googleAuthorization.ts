import { exportStatusParameter } from "../model/exportConfirmation";

export class UnsafeAuthorizationUrlError extends Error {
  constructor() {
    super("The authorization address does not belong to Google.");
    this.name = "UnsafeAuthorizationUrlError";
  }
}

function parseUrl(value: string) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

export function assertGoogleAuthorizationUrl(value: string) {
  const url = parseUrl(value);
  if (
    url?.origin !== "https://accounts.google.com" ||
    url.username ||
    url.password
  ) {
    throw new UnsafeAuthorizationUrlError();
  }
  return url.href;
}

function replaceStatusInAddress(search: string) {
  window.history.replaceState(
    window.history.state,
    "",
    `${window.location.pathname}${search}`,
  );
}

/**
 * The browser Back button is how people give up at Google. The status left in
 * this address makes the page ask the server for the report and its filters.
 */
export function goToGoogle(
  authorizationUrl: string,
  navigate: (url: string) => void = (url) => window.location.assign(url),
) {
  const url = assertGoogleAuthorizationUrl(authorizationUrl);
  replaceStatusInAddress(`?${exportStatusParameter}=pending`);
  navigate(url);
}

export function forgetGooglePass() {
  replaceStatusInAddress("");
}
