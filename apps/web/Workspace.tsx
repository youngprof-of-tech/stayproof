import { useEffect, useState, type FormEvent } from "react";
import type { Membership } from "../api/organizations";

type User = { name: string; email: string };
async function api<T>(path: string, data?: object): Promise<T> {
  const response = await fetch(
    "/api/" + path,
    data && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    },
  );
  const body = await response.json();
  if (!response.ok)
    throw new Error(
      (body as { error?: string }).error ??
        "The request could not be completed.",
    );
  return body as T;
}

export function Workspace() {
  const [user, setUser] = useState<User | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [active, setActive] = useState<Membership | null>(null);
  const [creating, setCreating] = useState(false);
  const [register, setRegister] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function choose(id: string) {
    const organization = await api<Membership>(
      "organizations/" + encodeURIComponent(id),
    );
    setActive(organization);
    setCreating(false);
    history.replaceState(null, "", "?organization=" + encodeURIComponent(id));
  }
  async function refresh(
    preferred = new URLSearchParams(location.search).get("organization"),
  ) {
    const session = await api<{ user: User } | null>("auth/get-session");
    setUser(session?.user ?? null);
    if (!session) return;
    const businesses = await api<Membership[]>("organizations");
    setMemberships(businesses);
    const id =
      businesses.find((item) => item.id === preferred)?.id ?? businesses[0]?.id;
    if (id) await choose(id);
    else setCreating(true);
  }
  useEffect(() => {
    refresh()
      .catch(() =>
        setError("Could not load your workspace. Refresh to try again."),
      )
      .finally(() => setLoading(false));
    // The initial session load runs once.
  }, []);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }
  function submit(
    event: FormEvent<HTMLFormElement>,
    action: (data: FormData) => Promise<void>,
  ) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(() => action(data));
  }
  const field = (
    label: string,
    name: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <label className="grid gap-1 font-medium">
      {label}
      <input
        required
        name={name}
        className="rounded-lg border border-[#a6b7ad] px-3 py-2"
        {...props}
      />
    </label>
  );
  const button =
    "rounded-lg bg-[#172c27] px-4 py-2 font-semibold text-white disabled:opacity-50";
  return (
    <section
      aria-labelledby="workspace-title"
      className="mt-10 max-w-2xl rounded-2xl border border-[#dce4da] bg-white p-6 sm:p-8"
    >
      <h2 id="workspace-title" className="mb-4 text-2xl font-semibold">
        {active?.name ??
          (user
            ? "Set up your business"
            : register
              ? "Create an account"
              : "Sign in to StayProof")}
      </h2>
      {error && (
        <p role="alert" className="mb-4 text-red-800">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Loading your workspace…</p>
      ) : !user ? (
        <form
          className="grid gap-4"
          onSubmit={(event) =>
            submit(event, async (data) => {
              await api(
                "auth/" + (register ? "sign-up/email" : "sign-in/email"),
                Object.fromEntries(data),
              );
              await refresh();
            })
          }
        >
          {register &&
            field("Name", "name", { autoComplete: "name", maxLength: 120 })}
          {field("Email", "email", {
            type: "email",
            autoComplete: "email",
            maxLength: 254,
          })}
          {field("Password", "password", {
            type: "password",
            autoComplete: register ? "new-password" : "current-password",
            minLength: register ? 12 : undefined,
            maxLength: 128,
          })}
          <button disabled={busy} className={button}>
            {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
          </button>
          <button
            type="button"
            disabled={busy}
            className="justify-self-start underline"
            onClick={() => {
              setRegister(!register);
              setError("");
            }}
          >
            {register
              ? "Already registered? Sign in"
              : "New to StayProof? Create an account"}
          </button>
        </form>
      ) : (
        <div className="grid gap-5">
          <details>
            <summary className="cursor-pointer font-semibold">Account</summary>
            <p>
              {user.name} · {user.email}
            </p>
            <button
              disabled={busy}
              className="mt-2 underline"
              onClick={() =>
                void run(async () => {
                  await api("auth/sign-out", {});
                  setUser(null);
                  setActive(null);
                  setMemberships([]);
                  setRegister(false);
                  setCreating(false);
                  history.replaceState(null, "", location.pathname);
                })
              }
            >
              Log out
            </button>
          </details>
          {memberships.length > 0 && (
            <label className="grid gap-1 font-medium">
              Organization
              <select
                disabled={busy}
                className="rounded-lg border border-[#a6b7ad] px-3 py-2"
                value={active?.id ?? ""}
                onChange={(event) => void run(() => choose(event.target.value))}
              >
                <option value="" disabled>
                  Select an organization
                </option>
                {memberships.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {creating ? (
            <form
              className="grid gap-4"
              onSubmit={(event) =>
                submit(event, async (data) => {
                  const result = await api<{ id: string }>(
                    "organizations",
                    Object.fromEntries(data),
                  );
                  await refresh(result.id);
                })
              }
            >
              {field("Business name", "name", { maxLength: 120 })}
              {field("Business type", "businessType", {
                defaultValue: "Shortlet Operator",
                maxLength: 80,
              })}
              {field("Country code", "country", {
                defaultValue: "NG",
                pattern: "[A-Z]{2}",
              })}
              {field("Currency code", "currency", {
                defaultValue: "NGN",
                pattern: "[A-Z]{3}",
              })}
              <button disabled={busy} className={button}>
                {busy ? "Creating organization…" : "Create organization"}
              </button>
              {active && (
                <button
                  type="button"
                  className="underline"
                  onClick={() => setCreating(false)}
                >
                  Cancel
                </button>
              )}
            </form>
          ) : (
            active && (
              <>
                <p>
                  Role{" "}
                  <span className="font-semibold capitalize">
                    {active.role}
                  </span>
                </p>
                <p className="text-[#435751]">
                  Use Verify and Guard Lite to explore the planned tools for
                  this workspace.
                </p>
                <button
                  disabled={busy}
                  className="justify-self-start underline"
                  onClick={() => setCreating(true)}
                >
                  Create another organization
                </button>
              </>
            )
          )}
        </div>
      )}
    </section>
  );
}
