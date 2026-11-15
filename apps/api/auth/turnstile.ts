export interface TurnstileOptions {
  secret: string;
  token: string;
  remoteIp?: string;
  expectedHostname?: string;
  expectedAction?: string;
  fetcher?: typeof fetch;
}

interface TurnstileResult {
  success: boolean;
  hostname?: string;
  action?: string;
}

export async function verifyTurnstile(
  options: TurnstileOptions,
): Promise<boolean> {
  if (!options.token) return false;
  const body = new FormData();
  body.set("secret", options.secret);
  body.set("response", options.token);
  if (options.remoteIp) body.set("remoteip", options.remoteIp);
  body.set("idempotency_key", crypto.randomUUID());
  try {
    const response = await (options.fetcher ?? fetch)(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      { method: "POST", body },
    );
    if (!response.ok) return false;
    const result = (await response.json()) as TurnstileResult;
    return Boolean(
      result.success &&
      (!options.expectedHostname ||
        result.hostname === options.expectedHostname) &&
      (!options.expectedAction || result.action === options.expectedAction),
    );
  } catch {
    return false;
  }
}
