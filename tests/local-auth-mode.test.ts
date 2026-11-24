import assert from "node:assert/strict";
import { test } from "node:test";
import { localAuthenticationMode } from "../apps/api/auth/local-mode.ts";

const local = {
  appEnv: "development",
  configuredOrigin: "http://127.0.0.1:5173",
  requestOrigin: "http://127.0.0.1:5173",
  isolatedDatabaseSetting: "true",
};

test("local fast path requires every isolated development invariant", () => {
  assert.equal(
    localAuthenticationMode({ ...local, fastPathSetting: "true" }),
    "local-fast-path",
  );
  assert.equal(
    localAuthenticationMode({ ...local, fastPathSetting: "false" }),
    "local-full-security",
  );
  assert.equal(
    localAuthenticationMode({
      ...local,
      appEnv: "production",
      fastPathSetting: "true",
    }),
    "invalid",
  );
  assert.equal(
    localAuthenticationMode({
      ...local,
      isolatedDatabaseSetting: undefined,
      fastPathSetting: "true",
    }),
    "invalid",
  );
  assert.equal(
    localAuthenticationMode({
      ...local,
      requestOrigin: "https://stayproof-staging.example",
      fastPathSetting: "true",
    }),
    "invalid",
  );
  assert.equal(
    localAuthenticationMode({ ...local, fastPathSetting: "yes" }),
    "invalid",
  );
});

test("deployed authentication cannot be changed by a browser request", () => {
  assert.equal(
    localAuthenticationMode({
      appEnv: "production",
      configuredOrigin: "https://stayproof.example",
      requestOrigin: "https://stayproof.example",
    }),
    "deployed",
  );
  assert.equal(
    localAuthenticationMode({
      appEnv: "production",
      configuredOrigin: "https://stayproof.example",
      requestOrigin: "https://stayproof.example",
      fastPathSetting: "true",
      isolatedDatabaseSetting: "true",
    }),
    "invalid",
  );
});
