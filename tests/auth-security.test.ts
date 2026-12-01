import assert from "node:assert/strict";
import test from "node:test";
import { authEmailContent } from "../apps/api/auth/email.ts";
import { verifyTurnstile } from "../apps/api/auth/turnstile.ts";
import { isDuplicateAccountResponse } from "../apps/api/auth/signup-response.ts";
import {
  authenticationHeaders,
  trustedClientIp,
} from "../apps/api/auth/client-ip.ts";

function cloudflareRequest(ip?: string) {
  const request = new Request(
    "https://app.stayproof.ng/api/auth/sign-in/email",
    {
      headers: {
        ...(ip && { "CF-Connecting-IP": ip }),
        "X-Forwarded-For": "203.0.113.99",
        "X-Real-IP": "203.0.113.98",
      },
    },
  );
  Object.defineProperty(request, "cf", { value: { colo: "LOS" } });
  return request;
}

test("verification email has branded HTML and a plain-text alternative", () => {
  const content = authEmailContent({
    kind: "verification",
    to: "owner@example.com",
    actionUrl: "https://stayproof.example/verify?token=secret",
  });
  assert.match(content.subject, /Verify/);
  assert.match(content.html, /StayProof/);
  assert.match(content.text, /https:\/\/stayproof\.example/);
});

test("email templates escape action URLs in HTML", () => {
  const content = authEmailContent({
    kind: "password-reset",
    to: "owner@example.com",
    actionUrl: 'https://example.com/?x="><script>',
  });
  assert.doesNotMatch(content.html, /<script>/);
  assert.match(content.text, /Reset/);
});

test("Turnstile accepts only matching successful hostname and action", async () => {
  const fetcher = async () =>
    Response.json({
      success: true,
      hostname: "app.stayproof.ng",
      action: "signup",
    });
  assert.equal(
    await verifyTurnstile({
      secret: "secret",
      token: "token",
      expectedHostname: "app.stayproof.ng",
      expectedAction: "signup",
      fetcher,
    }),
    true,
  );
  assert.equal(
    await verifyTurnstile({
      secret: "secret",
      token: "token",
      expectedHostname: "evil.example",
      expectedAction: "signup",
      fetcher,
    }),
    false,
  );
});

test("Turnstile fails closed on missing token, rejection and provider errors", async () => {
  assert.equal(await verifyTurnstile({ secret: "secret", token: "" }), false);
  assert.equal(
    await verifyTurnstile({
      secret: "secret",
      token: "token",
      fetcher: async () => Response.json({ success: false }),
    }),
    false,
  );
  assert.equal(
    await verifyTurnstile({
      secret: "secret",
      token: "token",
      fetcher: async () => {
        throw new Error("offline");
      },
    }),
    false,
  );
});

test("production authentication trusts only a valid Cloudflare edge address", () => {
  const trusted = cloudflareRequest("197.210.64.12");
  assert.equal(trustedClientIp(trusted, false), "197.210.64.12");
  const headers = authenticationHeaders(trusted, false);
  assert.equal(headers.get("cf-connecting-ip"), "197.210.64.12");
  assert.equal(headers.has("x-forwarded-for"), false);
  assert.equal(headers.has("x-real-ip"), false);
});

test("missing, malformed and untrusted client IP headers fail closed", () => {
  assert.equal(trustedClientIp(cloudflareRequest(), false), undefined);
  assert.equal(
    trustedClientIp(cloudflareRequest("198.51.100.1, 203.0.113.2"), false),
    undefined,
  );
  assert.equal(
    trustedClientIp(cloudflareRequest("999.1.1.1"), false),
    undefined,
  );

  const direct = new Request(
    "https://app.stayproof.ng/api/auth/sign-in/email",
    {
      headers: { "CF-Connecting-IP": "197.210.64.12" },
    },
  );
  assert.equal(trustedClientIp(direct, false), undefined);
  assert.equal(
    authenticationHeaders(direct, false).has("cf-connecting-ip"),
    false,
  );
});

test("local authentication uses a server-controlled loopback bucket", () => {
  const request = new Request("http://127.0.0.1:8787/api/auth/sign-in/email", {
    headers: {
      "CF-Connecting-IP": "197.210.64.12",
      "X-Forwarded-For": "203.0.113.99",
    },
  });
  const headers = authenticationHeaders(request, true);
  assert.equal(headers.get("x-stayproof-local-client-ip"), "127.0.0.1");
  assert.equal(headers.has("cf-connecting-ip"), false);
  assert.equal(headers.has("x-forwarded-for"), false);
});

test("only Better Auth's exact duplicate-account response is classified as enumeration-safe", async () => {
  assert.equal(
    await isDuplicateAccountResponse(
      Response.json(
        {
          code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
          message: "User already exists. Use another email.",
        },
        { status: 422 },
      ),
    ),
    true,
  );
  assert.equal(
    await isDuplicateAccountResponse(
      Response.json({ code: "INVALID_EMAIL" }, { status: 422 }),
    ),
    false,
  );
  assert.equal(
    await isDuplicateAccountResponse(
      Response.json(
        { code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" },
        { status: 400 },
      ),
    ),
    false,
  );
});
