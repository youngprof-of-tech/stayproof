import {
  Building2,
  ChevronDown,
  Eye,
  EyeOff,
  LockKeyhole,
  LogOut,
  Mail,
  Plus,
  UserRound,
  ShieldCheck,
} from "lucide-react";
import {
  useEffect,
  useId,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import type { Membership } from "../api/organizations";
import { Brand } from "./Brand";
import { Properties } from "./Properties";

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

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  name: string;
  icon?: typeof Mail;
  hint?: string;
  trailing?: ReactNode;
};

function Field({
  label,
  name,
  icon: Icon,
  hint,
  trailing,
  ...props
}: FieldProps) {
  const id = useId();
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <span className="input-wrap">
        {Icon && <Icon size={18} aria-hidden="true" />}
        <input
          id={id}
          required
          name={name}
          aria-describedby={hint ? `${id}-hint` : undefined}
          {...props}
        />
        {trailing}
      </span>
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </label>
  );
}

export function Workspace() {
  const [user, setUser] = useState<User | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [active, setActive] = useState<Membership | null>(null);
  const [creating, setCreating] = useState(false);
  const [register, setRegister] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [properties, setProperties] = useState(false);

  async function choose(id: string) {
    const organization = await api<Membership>(
      "organizations/" + encodeURIComponent(id),
    );
    setActive(organization);
    setCreating(false);
    setProperties(true);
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
  const passwordToggle = (
    <button
      type="button"
      className="input-action"
      aria-label={showPassword ? "Hide password" : "Show password"}
      onClick={() => setShowPassword(!showPassword)}
    >
      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  );

  return (
    <section aria-labelledby="workspace-title" className="workspace-card">
      <div className="auth-brand">
        <Brand />
      </div>
      {loading ? (
        <div className="loading-state" role="status">
          <span />
          Preparing your workspace…
        </div>
      ) : !user ? (
        <>
          <div className="form-heading">
            <p className="eyebrow">Secure account access</p>
            <h2 id="workspace-title">
              {register ? "Create your account" : "Welcome back"}
            </h2>
            <p>
              {register
                ? "Start with your details. Your business setup comes next."
                : "Sign in to manage your properties, assets and inspections."}
            </p>
          </div>
          {error && (
            <p role="alert" className="alert error-alert">
              {error}
            </p>
          )}
          <form
            className="auth-form"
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
            {register && (
              <Field
                label="Full name"
                name="name"
                icon={UserRound}
                autoComplete="name"
                maxLength={120}
                placeholder="Your full name"
              />
            )}
            <Field
              label="Email address"
              name="email"
              icon={Mail}
              type="email"
              autoComplete="email"
              maxLength={254}
              placeholder="you@company.com"
            />
            <Field
              label="Password"
              name="password"
              icon={LockKeyhole}
              type={showPassword ? "text" : "password"}
              autoComplete={register ? "new-password" : "current-password"}
              minLength={register ? 12 : undefined}
              maxLength={128}
              placeholder={
                register ? "At least 12 characters" : "Your password"
              }
              hint={register ? "Use at least 12 characters." : undefined}
              trailing={passwordToggle}
            />
            <button
              disabled={busy}
              className="button primary-button"
              type="submit"
            >
              {busy ? (
                <>
                  <span className="spinner" />
                  {register ? "Creating account…" : "Signing in…"}
                </>
              ) : register ? (
                "Create account"
              ) : (
                "Sign in"
              )}
            </button>
            <p className="form-switch">
              {register ? "Already have an account?" : "New to StayProof?"}
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setRegister(!register);
                  setShowPassword(false);
                  setError("");
                }}
              >
                {register ? "Sign in" : "Create an account"}
              </button>
            </p>
          </form>
          <p className="security-note">
            <LockKeyhole size={14} />
            Your session is protected and managed securely.
          </p>
        </>
      ) : (
        <div className="dashboard-shell">
          <aside className="dashboard-sidebar">
            <div className="dashboard-brand">
              <Brand />
            </div>
            <div className="sidebar-organization">
              <span>Workspace</span>
              <strong>{active?.name ?? "StayProof"}</strong>
            </div>
            <nav aria-label="Workspace navigation">
              <button
                className={properties ? "active" : ""}
                onClick={() => setProperties(true)}
              >
                <Building2 size={18} /> Properties
              </button>
            </nav>
            <div className="sidebar-trust">
              <ShieldCheck size={17} />
              <span>
                Protected workspace<small>Organization-scoped access</small>
              </span>
            </div>
          </aside>
          <div className="dashboard-main">
            <div className="workspace-heading">
              <div>
                <p className="eyebrow">Organization workspace</p>
                <h2 id="workspace-title">
                  {active?.name ?? "Set up your business"}
                </h2>
              </div>
              <details className="account-menu">
                <summary>
                  <UserRound size={18} />
                  <span>{user.name}</span>
                  <ChevronDown size={15} />
                </summary>
                <div>
                  <p>{user.email}</p>
                  <button
                    disabled={busy}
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
                    <LogOut size={16} />
                    Log out
                  </button>
                </div>
              </details>
            </div>
            {error && (
              <p role="alert" className="alert error-alert">
                {error}
              </p>
            )}
            {memberships.length > 0 && (
              <label className="select-field">
                <span>Organization</span>
                <span>
                  <Building2 size={18} />
                  <select
                    disabled={busy}
                    value={active?.id ?? ""}
                    onChange={(event) =>
                      void run(() => choose(event.target.value))
                    }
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
                  <ChevronDown size={17} />
                </span>
              </label>
            )}
            {properties && active ? (
              <Properties
                organization={active}
                onBack={() => setProperties(false)}
              />
            ) : creating ? (
              <form
                className="auth-form organization-form"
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
                <div className="form-heading compact">
                  <h3>Create a business organization</h3>
                  <p>Set the defaults used for your shortlet operations.</p>
                </div>
                <Field
                  label="Business name"
                  name="name"
                  icon={Building2}
                  maxLength={120}
                  placeholder="Lekki Luxury Stays"
                />
                <Field
                  label="Business type"
                  name="businessType"
                  defaultValue="Shortlet Operator"
                  maxLength={80}
                />
                <div className="field-row">
                  <Field
                    label="Country"
                    name="country"
                    defaultValue="NG"
                    pattern="[A-Z]{2}"
                    maxLength={2}
                  />
                  <Field
                    label="Currency"
                    name="currency"
                    defaultValue="NGN"
                    pattern="[A-Z]{3}"
                    maxLength={3}
                  />
                </div>
                <button disabled={busy} className="button primary-button">
                  {busy ? "Creating organization…" : "Create organization"}
                </button>
                {active && (
                  <button
                    type="button"
                    className="button text-button"
                    onClick={() => setCreating(false)}
                  >
                    Cancel
                  </button>
                )}
              </form>
            ) : (
              active && (
                <div className="workspace-summary">
                  <span className="role-pill">{active.role}</span>
                  <h3>Your organization is ready.</h3>
                  <p>
                    Register and navigate your locations, buildings, apartments,
                    rooms and shared areas.
                  </p>
                  <button
                    className="button primary-button"
                    onClick={() => setProperties(true)}
                  >
                    <Building2 size={17} />
                    Open Properties
                  </button>
                  <button
                    disabled={busy}
                    className="button secondary-button"
                    onClick={() => setCreating(true)}
                  >
                    <Plus size={17} />
                    Create another organization
                  </button>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </section>
  );
}
