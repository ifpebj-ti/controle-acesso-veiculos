import { AxiosError, AxiosHeaders } from "axios";

/** What `api` rejects with when the session could not be renewed in time. */
export function unsentRequest() {
  const config = { headers: new AxiosHeaders(), sessionRenewalUnknown: true };
  return new AxiosError("not sent", "ERR_BAD_REQUEST", config, null, {
    config,
    data: null,
    headers: {},
    status: 401,
    statusText: "",
  });
}
