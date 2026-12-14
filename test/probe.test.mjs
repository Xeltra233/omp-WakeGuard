import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyFailure, parseFailureEnvelope } from "../src/probe.ts";

for (const status of [401, 403, 429, 503]) {
  for (const separator of [": ", " "]) {
    test(`JSON ${status}${JSON.stringify(separator)} remains an API failure`, () => {
      // Transport-like wording inside JSON is still a provider response.
      const errorMessage = `${status}${separator}{"detail":"connection refused"}`;
      assert.deepEqual(parseFailureEnvelope(errorMessage), { status, structured: true });
      assert.equal(classifyFailure({ errorMessage }), "api");
    });
  }
}

test("OMP 19 HTML 503 is an outage, not an unknown failure", () => {
  assert.equal(classifyFailure({ errorMessage: "503 <html>Service Unavailable</html>" }), "outage");
  assert.equal(classifyFailure({ errorMessage: "403 <html>Access denied</html>" }), "unknown");
});

test("legacy parenthesized and truncated JSON errors remain supported", () => {
  assert.equal(classifyFailure({ errorMessage: 'API error (503): {"detail":"maintenance"}' }), "api");
  assert.equal(classifyFailure({ errorMessage: '503: {"detail":"maintenance ... [truncated 100 chars]' }), "api");
});

test("unstructured or malformed messages never prove a JSON response", () => {
  for (const errorMessage of ["503 upstream unavailable", "503 {not json}", '5030 {"detail":"x"}', '503{"detail":"x"}']) {
    assert.equal(parseFailureEnvelope(errorMessage).structured, false);
    assert.notEqual(classifyFailure({ errorMessage }), "api");
  }
});

test("OMP client errors with provider fields do not need a classification probe", () => {
  const errorMessage = "401 Incorrect API key provided (type=invalid_request_error param=fixture_structured_error)";
  assert.equal(classifyFailure({ errorMessage }), "api");
  assert.equal(classifyFailure({ errorMessage: "429 Quota exceeded (type=rate_limit_error)" }), "api");
  assert.equal(classifyFailure({ status: 401, contentType: "text/html", errorMessage }), "unknown");
});

test("a plain, malformed or gateway response is not a normalized client error", () => {
  for (const errorMessage of ["401 Incorrect API key provided", "401 Unauthorized (type=)", "403 <html>Denied</html> (type=auth)"]) {
    assert.equal(classifyFailure({ errorMessage }), "unknown");
  }
  assert.equal(classifyFailure({ errorMessage: "503 Service Unavailable (type=gateway)" }), "outage");
});

test("same-attempt JSON metadata takes precedence over normalized error text", () => {
  assert.equal(classifyFailure({ status: 503, contentType: "application/json", errorMessage: "503 upstream unavailable" }), "api");
});
