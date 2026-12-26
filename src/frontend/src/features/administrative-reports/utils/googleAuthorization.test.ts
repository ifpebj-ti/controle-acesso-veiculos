import { afterEach, describe, expect, it, vi } from "vitest";

import {
  UnsafeAuthorizationUrlError,
  forgetGooglePass,
  goToGoogle,
} from "./googleAuthorization";

const google = "https://accounts.google.com/o/oauth2/v2/auth?state=fictitious";

describe("googleAuthorization", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("opens Google and leaves only the pending status in the address", () => {
    window.history.replaceState({ key: "router" }, "", "/relatorios");
    const navigate = vi.fn(() =>
      expect(window.location.search).toBe("?exportStatus=pending"),
    );
    goToGoogle(google, navigate);
    expect(navigate).toHaveBeenCalledExactlyOnceWith(google);
    expect(window.history.state).toEqual({ key: "router" });

    forgetGooglePass();
    expect(window.location.pathname + window.location.search).toBe(
      "/relatorios",
    );
  });

  it.each([
    "http://accounts.google.com/o/oauth2",
    "https://accounts.google.com.example.test/",
    "https://accounts.google.com:8443/",
    "https://accounts.google.com@example.test/",
    "https://someone@accounts.google.com/",
    "https://example.test/?next=https://accounts.google.com",
    "//accounts.google.com/",
    "/auth/google/start",
    "javascript:alert(1)",
    "",
  ])("refuses %s", (url) => {
    const navigate = vi.fn();
    expect(() => goToGoogle(url, navigate)).toThrow(
      UnsafeAuthorizationUrlError,
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  });
});
