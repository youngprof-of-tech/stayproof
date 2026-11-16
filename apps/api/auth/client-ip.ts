const CLOUDFLARE_IP_HEADER = "cf-connecting-ip";
const LOCAL_IP_HEADER = "x-stayproof-local-client-ip";

function isValidIp(value: string) {
  if (!value || value.includes(",") || /\s/.test(value)) return false;
  if (value.includes(":")) {
    try {
      new URL(`http://[${value}]/`);
      return true;
    } catch {
      return false;
    }
  }
  const octets = value.split(".");
  return (
    octets.length === 4 &&
    octets.every(
      (octet) =>
        /^\d{1,3}$/.test(octet) && Number(octet) >= 0 && Number(octet) <= 255,
    )
  );
}

function hasCloudflareContext(request: Request) {
  return Boolean((request as Request & { cf?: unknown }).cf);
}

export function trustedClientIp(request: Request, local: boolean) {
  if (local || !hasCloudflareContext(request)) return undefined;
  const candidate = request.headers.get(CLOUDFLARE_IP_HEADER)?.trim() ?? "";
  return isValidIp(candidate) ? candidate : undefined;
}

export function authenticationHeaders(request: Request, local: boolean) {
  const headers = new Headers(request.headers);
  headers.delete("x-forwarded-for");
  headers.delete("x-real-ip");
  headers.delete(CLOUDFLARE_IP_HEADER);
  headers.delete(LOCAL_IP_HEADER);

  if (local) headers.set(LOCAL_IP_HEADER, "127.0.0.1");
  else {
    const clientIp = trustedClientIp(request, false);
    if (clientIp) headers.set(CLOUDFLARE_IP_HEADER, clientIp);
  }
  return headers;
}

export function authenticationIpHeader(local: boolean) {
  return local ? LOCAL_IP_HEADER : CLOUDFLARE_IP_HEADER;
}
