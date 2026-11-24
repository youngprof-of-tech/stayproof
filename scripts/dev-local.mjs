/* global console, process */
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import net from "node:net";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const varsPath = resolve(root, ".dev.vars");
const browserOrigin = "http://127.0.0.1:5173";
const npmCli = process.env.npm_execpath;

function fail(message) {
  console.error(`\nLocal startup failed: ${message}`);
  process.exit(1);
}

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 13))
  fail(`Node.js 22.13+ is required; found ${process.versions.node}.`);
if (
  !npmCli ||
  spawnSync(process.execPath, [npmCli, "--version"], { stdio: "ignore" })
    .status !== 0
)
  fail("npm is unavailable. Install Node.js 22.13+ and retry.");

function parseVars(source) {
  return new Map(
    source
      .split(/\r?\n/)
      .filter((line) => line && !line.startsWith("#") && line.includes("="))
      .map((line) => {
        const separator = line.indexOf("=");
        return [line.slice(0, separator), line.slice(separator + 1)];
      }),
  );
}

const existing = existsSync(varsPath) ? readFileSync(varsPath, "utf8") : "";
const variables = parseVars(existing);
let changed = !existing;
function ensure(name, valid, create) {
  const current = variables.get(name);
  if (current && valid(current)) return;
  variables.set(name, create());
  changed = true;
}
ensure(
  "APP_ENV",
  (value) => value === "development",
  () => "development",
);
ensure(
  "BETTER_AUTH_URL",
  (value) => value === browserOrigin,
  () => browserOrigin,
);
ensure(
  "BETTER_AUTH_SECRET",
  (value) => value.length >= 32,
  () => randomBytes(48).toString("base64url"),
);
ensure(
  "LOCAL_AUTH_FAST_PATH",
  (value) => value === "true" || value === "false",
  () => "true",
);
ensure(
  "LOCAL_D1_ISOLATED",
  (value) => value === "true",
  () => "true",
);
ensure(
  "AUTH_EMAIL_CAPTURE_KEY",
  (value) => value.length >= 32,
  () => randomBytes(32).toString("base64url"),
);
ensure(
  "TURNSTILE_HOSTNAME",
  (value) => value === "127.0.0.1",
  () => "127.0.0.1",
);

if (changed) {
  const preferred = [
    "APP_ENV",
    "BETTER_AUTH_URL",
    "BETTER_AUTH_SECRET",
    "LOCAL_AUTH_FAST_PATH",
    "LOCAL_D1_ISOLATED",
    "AUTH_EMAIL_CAPTURE_KEY",
    "TURNSTILE_HOSTNAME",
  ];
  const names = [
    ...preferred,
    ...[...variables.keys()].filter((name) => !preferred.includes(name)),
  ];
  writeFileSync(
    varsPath,
    `${names.map((name) => `${name}=${variables.get(name)}`).join("\n")}\n`,
    { mode: 0o600 },
  );
  console.log(
    existing
      ? "Repaired incomplete local configuration without replacing valid values."
      : "Created private local authentication configuration.",
  );
} else console.log("Using existing valid local authentication configuration.");

function portAvailable(port) {
  return new Promise((resolvePort) => {
    const server = net.createServer();
    server.once("error", () => resolvePort(false));
    server.once("listening", () => server.close(() => resolvePort(true)));
    server.listen(port, "127.0.0.1");
  });
}
for (const port of [5173])
  if (!(await portAvailable(port)))
    fail(
      `port ${port} is already in use. Stop the existing local process and retry.`,
    );

console.log("Applying local D1 migrations…");
const migration = spawnSync(
  process.execPath,
  [npmCli, "run", "db:migrate:local"],
  {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, CI: "1" },
  },
);
if (migration.status !== 0) fail("local D1 migration failed.");

console.log("Building Worker-served assets…");
const build = spawnSync(process.execPath, [npmCli, "run", "build"], {
  cwd: root,
  stdio: "inherit",
  env: process.env,
});
if (build.status !== 0) fail("frontend asset build failed.");

console.log(`\nStarting StayProof at ${browserOrigin}`);
console.log(
  variables.get("LOCAL_AUTH_FAST_PATH") === "true"
    ? "Local authentication fast path: enabled (new accounts enter the dashboard immediately)."
    : `Local authentication fast path: disabled (verify through ${browserOrigin}/api/auth/dev-inbox).`,
);
console.log(`Local email inbox: ${browserOrigin}/api/auth/dev-inbox`);
console.log(
  "The single local Worker serves both the app and API. Secrets were not printed.\n",
);
