import assert from "node:assert/strict";
import { test } from "node:test";

import { keepSecret, redact } from "./secrets.ts";

test("hides the session headers that Playwright lists in a failure", () => {
  const log = [
    "apiRequestContext.post: socket hang up",
    "Call log:",
    "  - → POST http://localhost:8080/api/access-records/entries",
    "  -   accept: application/json",
    "  -   authorization: Bearer fictional-token",
    "  -   cookie: cav_refresh=fictional-session; cav_csrf=fictional-cookie",
    "  -   x-csrf-token: fictional-header",
    "  -   set-cookie: cav_refresh=fictional-renewal; path=/; httponly",
  ].join("\n");

  const clean = redact(log);

  assert.doesNotMatch(clean, /fictional/);
  // What explains the failure stays.
  assert.match(clean, /socket hang up/);
  assert.match(
    clean,
    /POST http:\/\/localhost:8080\/api\/access-records\/entries/,
  );
  assert.match(clean, /accept: application\/json/);
});

test("hides a registered value and a token anywhere in the text", () => {
  keepSecret("Fictional$Password.1");

  assert.equal(
    redact('fill("Fictional$Password.1") eyJhbGciOi.eyJzdWIiOi.c2lnbmF0'),
    'fill("[oculto]") [oculto]',
  );
});
