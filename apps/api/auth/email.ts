export type AuthEmailKind =
  "verification" | "password-reset" | "team-invitation";

export interface AuthEmail {
  kind: AuthEmailKind;
  to: string;
  actionUrl: string;
  organizationName?: string;
  role?: "cleaner" | "maintenance" | "owner_viewer";
  expiresAt?: string;
}

type CapturedAuthEmail = AuthEmail & { id: string; createdAt: string };

export interface TransactionalEmailProvider {
  send(message: AuthEmail): Promise<void>;
}

const capturedEmails = new Map<string, CapturedAuthEmail[]>();

export function captureEmailProvider(): TransactionalEmailProvider {
  return {
    async send(message) {
      const key = message.to.trim().toLowerCase();
      capturedEmails.set(key, [
        ...(capturedEmails.get(key) ?? []),
        {
          ...message,
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
        },
      ]);
    },
  };
}

export function listCapturedEmails() {
  return [...capturedEmails.values()]
    .flat()
    .map(({ id, kind, to, createdAt }) => ({ id, kind, to, createdAt }))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export function findCapturedEmail(id: string) {
  for (const messages of capturedEmails.values()) {
    const message = messages.find((candidate) => candidate.id === id);
    if (message) return message;
  }
  return null;
}

export function takeCapturedEmail(email: string, kind: AuthEmailKind) {
  const key = email.trim().toLowerCase();
  const messages = capturedEmails.get(key) ?? [];
  let index = -1;
  for (let candidate = messages.length - 1; candidate >= 0; candidate -= 1) {
    if (messages[candidate].kind === kind) {
      index = candidate;
      break;
    }
  }
  if (index < 0) return null;
  const [message] = messages.splice(index, 1);
  if (messages.length) capturedEmails.set(key, messages);
  else capturedEmails.delete(key);
  return message;
}

function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!,
  );
}

export function authEmailContent(message: AuthEmail) {
  if (message.kind === "team-invitation") {
    const organization = escapeHtml(
      message.organizationName ?? "a StayProof team",
    );
    const role = escapeHtml(
      message.role === "owner_viewer"
        ? "Property Owner Viewer"
        : message.role === "maintenance"
          ? "Maintenance technician"
          : "Cleaner",
    );
    const expiry = escapeHtml(message.expiresAt ?? "the stated expiry time");
    const url = escapeHtml(message.actionUrl);
    const title = `Join ${message.organizationName ?? "a StayProof team"}`;
    const instruction = `${message.organizationName ?? "A StayProof company"} invited you as ${message.role === "owner_viewer" ? "a Property Owner Viewer" : message.role === "maintenance" ? "a Maintenance technician" : "a Cleaner"}. Sign in with this exact email address, or create and verify an account, before accepting.`;
    return {
      subject: title,
      text: `${title}\n\n${instruction}\n\n${message.actionUrl}\n\nThis single-use invitation expires at ${message.expiresAt ?? "the stated expiry time"}. Opening the link does not grant access. StayProof will never ask for your password by email.`,
      html: `<!doctype html><html><body style="margin:0;background:#f7f8f4;font-family:Arial,sans-serif;color:#253a38"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:32px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:auto;background:#fff;border:1px solid #dce5e0;border-radius:16px"><tr><td style="padding:32px"><div style="font-weight:800;color:#102a2b;font-size:20px">StayProof</div><p style="font-size:13px;font-weight:700;color:#187b73;margin:28px 0 8px">TEAM INVITATION</p><h1 style="font-size:24px;color:#102a2b;margin:0 0 12px">Join ${organization}</h1><p style="line-height:1.6;margin:0 0 8px">You were invited as <strong>${role}</strong>.</p><p style="line-height:1.6;margin:0 0 24px">Sign in with this exact email address, or create and verify an account, before accepting.</p><a href="${url}" style="display:inline-block;background:#187b73;color:#fff;text-decoration:none;font-weight:700;padding:13px 20px;border-radius:10px">Review invitation</a><p style="font-size:13px;line-height:1.5;color:#667773;margin:28px 0 0">This single-use invitation expires at ${expiry}. Opening it does not grant access. StayProof will never ask for your password by email.</p></td></tr></table></td></tr></table></body></html>`,
    };
  }
  const verification = message.kind === "verification";
  const title = verification
    ? "Verify your StayProof email"
    : "Reset your StayProof password";
  const instruction = verification
    ? "Confirm this email address to securely access your StayProof workspace."
    : "Use this secure link to choose a new StayProof password. If you did not request this, you can ignore this email.";
  const button = verification ? "Verify email" : "Reset password";
  const url = escapeHtml(message.actionUrl);
  return {
    subject: title,
    text: `${title}\n\n${instruction}\n\n${message.actionUrl}\n\nThis link is time-limited. StayProof will never ask for your password by email.`,
    html: `<!doctype html><html><body style="margin:0;background:#f7f8f4;font-family:Arial,sans-serif;color:#253a38"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:32px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:auto;background:#fff;border:1px solid #dce5e0;border-radius:16px"><tr><td style="padding:32px"><div style="font-weight:800;color:#102a2b;font-size:20px">StayProof</div><h1 style="font-size:24px;color:#102a2b;margin:28px 0 12px">${title}</h1><p style="line-height:1.6;margin:0 0 24px">${instruction}</p><a href="${url}" style="display:inline-block;background:#187b73;color:#fff;text-decoration:none;font-weight:700;padding:13px 20px;border-radius:10px">${button}</a><p style="font-size:13px;line-height:1.5;color:#667773;margin:28px 0 0">This link is time-limited. StayProof will never ask for your password by email.</p></td></tr></table></td></tr></table></body></html>`,
  };
}

export function resendEmailProvider(
  apiKey: string,
  from: string,
): TransactionalEmailProvider {
  return {
    async send(message) {
      const content = authEmailContent(message);
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ from, to: [message.to], ...content }),
      });
      if (!response.ok)
        throw new Error(
          `Email provider rejected request (${response.status}).`,
        );
    },
  };
}
