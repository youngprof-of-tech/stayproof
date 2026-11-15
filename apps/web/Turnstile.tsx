import { useEffect, useRef } from "react";

declare global {
  interface Window {
    turnstile?: {
      render(element: HTMLElement, options: Record<string, unknown>): string;
      remove(widgetId: string): void;
    };
  }
}

export function Turnstile({
  siteKey,
  action,
  onToken,
}: {
  siteKey: string | null;
  action: string;
  onToken(token: string): void;
}) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!siteKey || !container.current) return;
    const scriptId = "cloudflare-turnstile-script";
    let widgetId = "";
    const render = () => {
      if (window.turnstile && container.current && !widgetId) {
        widgetId = window.turnstile.render(container.current, {
          sitekey: siteKey,
          action,
          callback: onToken,
          "expired-callback": () => onToken(""),
          "error-callback": () => onToken(""),
        });
      }
    };
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.src =
        "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.addEventListener("load", render, { once: true });
      document.head.appendChild(script);
    } else render();
    return () => {
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [siteKey, action, onToken]);
  if (!siteKey) return null;
  return (
    <div
      className="turnstile-wrap"
      ref={container}
      aria-label="Security verification"
    />
  );
}
