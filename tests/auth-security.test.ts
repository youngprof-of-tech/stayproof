import assert from "node:assert/strict";
import test from "node:test";
import { authEmailContent } from "../apps/api/auth/email.ts";
import { verifyTurnstile } from "../apps/api/auth/turnstile.ts";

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
