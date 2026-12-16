/* global process, URL, fetch */

import { writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";

function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

const origin = new URL(option("origin", "http://127.0.0.1:5173"));
const path = option("path", "/api/health");
const total = Number.parseInt(option("requests", "200"), 10);
const concurrency = Number.parseInt(option("concurrency", "10"), 10);
const output = option("output", "");
const remoteAllowed = process.argv.includes("--allow-remote");

if (
  !["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname) &&
  !remoteAllowed
)
  throw new Error("Remote load testing requires explicit --allow-remote.");
if (!Number.isInteger(total) || total < 1 || total > 100_000)
  throw new Error("--requests must be between 1 and 100000.");
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 500)
  throw new Error("--concurrency must be between 1 and 500.");
if (!path.startsWith("/") || path.startsWith("//"))
  throw new Error("--path must be a same-origin absolute path.");

const target = new URL(path, origin);
const latencies = [];
const statuses = {};
let bytes = 0;
let next = 0;
const started = performance.now();

async function worker() {
  while (true) {
    const sequence = next++;
    if (sequence >= total) return;
    const requestStarted = performance.now();
    try {
      const response = await fetch(target, {
        headers: {
          Accept: "application/json",
          "User-Agent": "StayProof-load-test/1",
        },
      });
      const body = await response.arrayBuffer();
      bytes += body.byteLength;
      statuses[response.status] = (statuses[response.status] ?? 0) + 1;
    } catch {
      statuses.network_error = (statuses.network_error ?? 0) + 1;
    }
    latencies.push(performance.now() - requestStarted);
  }
}

await Promise.all(
  Array.from({ length: Math.min(concurrency, total) }, () => worker()),
);
const durationMs = performance.now() - started;
latencies.sort((a, b) => a - b);
const percentile = (value) =>
  Number(
    latencies[
      Math.min(latencies.length - 1, Math.ceil(latencies.length * value) - 1)
    ].toFixed(2),
  );
const successes = Object.entries(statuses).reduce(
  (count, [status, value]) =>
    Number(status) >= 200 && Number(status) < 400 ? count + value : count,
  0,
);
const report = {
  generatedAt: new Date().toISOString(),
  target: `${origin.origin}${path}`,
  requests: total,
  concurrency,
  durationMs: Number(durationMs.toFixed(2)),
  throughputPerSecond: Number(((total * 1000) / durationMs).toFixed(2)),
  successRate: Number((successes / total).toFixed(4)),
  statuses,
  latencyMs: {
    minimum: Number(latencies[0].toFixed(2)),
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    maximum: Number(latencies.at(-1).toFixed(2)),
  },
  responseBytes: bytes,
  limitations: [
    "Client-observed timings include local network and runtime overhead.",
    "D1 row reads/writes, Worker CPU and memory require provider telemetry.",
    "This runner does not establish fleet capacity or a 5000-user claim.",
  ],
};

if (output) await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (successes !== total) process.exitCode = 1;
