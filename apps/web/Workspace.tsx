import {
  Building2,
  ClipboardCheck,
  CalendarDays,
  ChevronDown,
  Eye,
  EyeOff,
  LockKeyhole,
  LayoutDashboard,
  Leaf,
  LogOut,
  Mail,
  Menu,
  Package,
  Plus,
  UserRound,
  UsersRound,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import type { Membership } from "../api/organizations";
import { Brand } from "./Brand";
import { Properties } from "./Properties";
import { Inventory } from "./Inventory";
import { Turnstile } from "./Turnstile";
import { Cleaning } from "./Cleaning";
import { Stays } from "./Stays";
import { Overview } from "./Overview";
import { Maintenance } from "./Maintenance";
import { OwnerViewer } from "./OwnerViewer";
import { Team } from "./Team";
import { ResponsibleStay } from "./ResponsibleStay";
import { OfflineStatus } from "./OfflineStatus";
import {
  configureOfflineIdentity,
  offlineQueueSummary,
  purgeOfflineAccount,
} from "./offline";

type User = { id: string; name: string; email: string; emailVerified: boolean };
type AuthView =
  | "signin"
  | "register"
  | "forgot"
  | "reset"
  | "check-email"
  | "reset-sent"
  | "reset-complete"
  | "verified";

type WorkspaceDestination =
  | "overview"
  | "properties"
  | "inventory"
  | "stays"
  | "cleaning"
  | "maintenance"
  | "responsible-stay"
  | "owner-access"
  | "team";

type InvitationPreview = {
  organizationName: string;
  role: string;
  expiresAt: string;
  status: string;
  maskedEmail: string;
};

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
  const initialAuth = new URLSearchParams(location.search).get("auth");
  const [authView, setAuthView] = useState<AuthView>(
    initialAuth === "reset"
      ? "reset"
      : initialAuth === "verified"
        ? "verified"
        : "signin",
  );
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [properties, setProperties] = useState(false);
  const [overview, setOverview] = useState(false);
  const [inventory, setInventory] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [stays, setStays] = useState(false);
  const [maintenance, setMaintenance] = useState(false);
  const [responsibleStay, setResponsibleStay] = useState(false);
  const [ownerViewer, setOwnerViewer] = useState(false);
  const [team, setTeam] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const moreDialogRef = useRef<HTMLDivElement>(null);
  const [turnstileSiteKey, setTurnstileSiteKey] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  const [invitationToken, setInvitationToken] = useState(
    new URLSearchParams(location.search).get("invitation") ??
      sessionStorage.getItem("stayproof.invitation") ??
      "",
  );
  const [invitationPreview, setInvitationPreview] =
    useState<InvitationPreview | null>(null);

  useEffect(() => {
    void configureOfflineIdentity(user?.id ?? null);
  }, [user?.id]);

  useEffect(() => {
    if ("serviceWorker" in navigator)
      void navigator.serviceWorker.register("/offline-shell.js");
  }, []);

  const destination: WorkspaceDestination = team
    ? "team"
    : responsibleStay
      ? "responsible-stay"
      : ownerViewer
        ? "owner-access"
        : maintenance
          ? "maintenance"
          : stays
            ? "stays"
            : cleaning
              ? "cleaning"
              : inventory
                ? "inventory"
                : properties
                  ? "properties"
                  : "overview";

  useEffect(() => {
    const url = new URL(location.href);
    const token = url.searchParams.get("invitation");
    if (!token) return;
    sessionStorage.setItem("stayproof.invitation", token);
    url.searchParams.delete("invitation");
    history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  function navigate(destination: WorkspaceDestination) {
    setOverview(destination === "overview");
    setProperties(destination === "properties");
    setInventory(destination === "inventory");
    setStays(destination === "stays");
    setCleaning(destination === "cleaning");
    setMaintenance(destination === "maintenance");
    setResponsibleStay(destination === "responsible-stay");
    setOwnerViewer(destination === "owner-access");
    setTeam(destination === "team");
    setMoreOpen(false);
  }

  useEffect(() => {
    if (!moreOpen) return;
    const dialog = moreDialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() =>
      dialog?.querySelector<HTMLElement>("button")?.focus(),
    );
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setMoreOpen(false);
        requestAnimationFrame(() => moreButtonRef.current?.focus());
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const controls = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (!controls.length) return;
      const first = controls[0];
      const last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [moreOpen]);

  async function choose(id: string) {
    const organization = await api<Membership>(
      "organizations/" + encodeURIComponent(id),
    );
    setActive(organization);
    setCreating(false);
    setOverview(
      !["cleaner", "maintenance", "owner_viewer"].includes(organization.role),
    );
    setProperties(false);
    setInventory(false);
    setCleaning(organization.role === "cleaner");
    setStays(false);
    setMaintenance(organization.role === "maintenance");
    setResponsibleStay(false);
    setOwnerViewer(organization.role === "owner_viewer");
    setTeam(false);
    setMoreOpen(false);
    const params = new URLSearchParams({ organization: id });
    history.replaceState(null, "", `?${params}`);
  }
  async function refresh(
    preferred = new URLSearchParams(location.search).get("organization"),
  ) {
    const session = await api<{ user: User } | null>("auth/get-session");
    setUser(session?.user ?? null);
    if (!session) return null;
    const businesses = await api<Membership[]>("organizations");
    setMemberships(businesses);
    const id =
      businesses.find((item) => item.id === preferred)?.id ?? businesses[0]?.id;
    if (id) await choose(id);
    else setCreating(true);
    return session;
  }
  useEffect(() => {
    if (invitationToken)
      fetch(
        `/api/team-invitations/preview?token=${encodeURIComponent(invitationToken)}`,
      )
        .then(async (response) => {
          if (!response.ok) throw new Error("Invitation not found.");
          return (await response.json()) as InvitationPreview;
        })
        .then(setInvitationPreview)
        .catch(() => setInvitationPreview(null));
    fetch("/api/auth/security-config")
      .then(
        async (response) =>
          (await response.json()) as { turnstileSiteKey?: string | null },
      )
      .then((value) => setTurnstileSiteKey(value.turnstileSiteKey ?? null))
      .catch(() => undefined);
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
  const register = authView === "register";
  function callbackUrl(auth: string) {
    const url = new URL(location.origin);
    url.searchParams.set("auth", auth);
    return url.toString();
  }
  const authTitle =
    authView === "forgot"
      ? "Reset your password"
      : authView === "reset"
        ? "Choose a new password"
        : authView === "check-email"
          ? "Check your email"
          : authView === "reset-sent"
            ? "Check your email"
            : authView === "reset-complete"
              ? "Password updated"
              : authView === "verified"
                ? "Email verified"
                : register
                  ? "Create your account"
                  : "Welcome back";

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
          {invitationPreview && (
            <div className="invitation-notice" role="status">
              <Mail size={20} />
              <div>
                <strong>
                  Invitation to {invitationPreview.organizationName}
                </strong>
                <p>
                  Sign in or create and verify the invited account (
                  {invitationPreview.maskedEmail}). Opening this link alone does
                  not grant access.
                </p>
              </div>
            </div>
          )}
          <div className="form-heading">
            <p className="eyebrow">Secure account access</p>
            <h2 id="workspace-title">{authTitle}</h2>
            <p>
              {authView === "forgot"
                ? "Enter your email and we’ll send a secure reset link if an account exists."
                : authView === "reset"
                  ? "Use at least 12 characters for your new password."
                  : authView === "check-email"
                    ? pendingEmail
                      ? "Open the verification link we sent, or request a fresh one below."
                      : "Enter your account email to request a fresh verification link."
                    : authView === "reset-sent"
                      ? "If an account exists for that address, a secure reset link is on its way."
                      : authView === "reset-complete"
                        ? "Your password has been changed and existing sessions were revoked."
                        : authView === "verified"
                          ? "Your address is confirmed. Sign in to continue."
                          : register
                            ? "Start with your details. Your business setup comes next."
                            : "Sign in to manage your properties, assets and inspections."}
            </p>
          </div>
          {error && (
            <p role="alert" className="alert error-alert">
              {error}
            </p>
          )}
          {["check-email", "reset-sent", "reset-complete", "verified"].includes(
            authView,
          ) ? (
            <div className="auth-form">
              {["check-email", "reset-sent"].includes(authView) &&
                ["127.0.0.1", "localhost"].includes(location.hostname) && (
                  <a
                    className="button secondary-button"
                    href="/api/auth/dev-inbox"
                  >
                    Open local email inbox
                  </a>
                )}
              {authView === "check-email" && (
                <>
                  <Field
                    label="Email address"
                    name="verificationEmail"
                    icon={Mail}
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    placeholder="you@company.com"
                    value={pendingEmail}
                    onChange={(event) => setPendingEmail(event.target.value)}
                  />
                  <Turnstile
                    siteKey={turnstileSiteKey}
                    action="resend"
                    onToken={setTurnstileToken}
                  />
                  <button
                    disabled={busy || !pendingEmail.trim()}
                    className="button secondary-button"
                    onClick={() =>
                      void run(async () => {
                        await api("auth/send-verification-email", {
                          email: pendingEmail,
                          callbackURL: callbackUrl("verified"),
                          turnstileToken,
                        });
                      })
                    }
                  >
                    Resend verification email
                  </button>
                </>
              )}
              <button
                className="button primary-button"
                onClick={() => {
                  setAuthView("signin");
                  setError("");
                  history.replaceState(null, "", location.pathname);
                }}
              >
                Continue to sign in
              </button>
            </div>
          ) : (
            <form
              className="auth-form"
              onSubmit={(event) =>
                submit(event, async (data) => {
                  const values = Object.fromEntries(data) as Record<
                    string,
                    string
                  >;
                  if (authView === "forgot") {
                    await api("auth/request-password-reset", {
                      email: values.email,
                      redirectTo: `${location.origin}/?auth=reset`,
                      turnstileToken,
                    });
                    setAuthView("reset-sent");
                  } else if (authView === "reset") {
                    const token = new URLSearchParams(location.search).get(
                      "token",
                    );
                    if (!token)
                      throw new Error(
                        "This reset link is invalid or has expired.",
                      );
                    await api("auth/reset-password", {
                      newPassword: values.password,
                      token,
                    });
                    setAuthView("reset-complete");
                  } else {
                    await api(
                      "auth/" + (register ? "sign-up/email" : "sign-in/email"),
                      {
                        ...values,
                        callbackURL: register
                          ? callbackUrl("verified")
                          : undefined,
                        turnstileToken: register ? turnstileToken : undefined,
                      },
                    );
                    if (register) {
                      const session = await refresh();
                      if (!session) {
                        setPendingEmail(values.email);
                        setAuthView("check-email");
                      }
                    } else await refresh();
                  }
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
              {authView !== "reset" && (
                <Field
                  label="Email address"
                  name="email"
                  icon={Mail}
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  placeholder="you@company.com"
                />
              )}
              {authView !== "forgot" && (
                <Field
                  label="Password"
                  name="password"
                  icon={LockKeyhole}
                  type={showPassword ? "text" : "password"}
                  autoComplete={
                    register || authView === "reset"
                      ? "new-password"
                      : "current-password"
                  }
                  minLength={register || authView === "reset" ? 12 : undefined}
                  maxLength={128}
                  placeholder={
                    register ? "At least 12 characters" : "Your password"
                  }
                  hint={register ? "Use at least 12 characters." : undefined}
                  trailing={passwordToggle}
                />
              )}
              {(register || authView === "forgot") && (
                <Turnstile
                  siteKey={turnstileSiteKey}
                  action={register ? "signup" : "password-reset"}
                  onToken={setTurnstileToken}
                />
              )}
              <button
                disabled={busy}
                className="button primary-button"
                type="submit"
              >
                {busy ? (
                  <>
                    <span className="spinner" />
                    {register
                      ? "Creating account…"
                      : authView === "forgot"
                        ? "Sending…"
                        : authView === "reset"
                          ? "Updating…"
                          : "Signing in…"}
                  </>
                ) : authView === "forgot" ? (
                  "Send reset link"
                ) : authView === "reset" ? (
                  "Update password"
                ) : register ? (
                  "Create account"
                ) : (
                  "Sign in"
                )}
              </button>
              {authView === "signin" && (
                <div className="auth-help-links">
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setAuthView("check-email");
                      setError("");
                    }}
                  >
                    Resend verification
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setAuthView("forgot");
                      setError("");
                    }}
                  >
                    Forgot password?
                  </button>
                </div>
              )}
              <p className="form-switch">
                {register ? "Already have an account?" : "New to StayProof?"}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setAuthView(register ? "signin" : "register");
                    setShowPassword(false);
                    setError("");
                  }}
                >
                  {register ? "Sign in" : "Create an account"}
                </button>
              </p>
            </form>
          )}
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
              {active &&
                !["cleaner", "maintenance", "owner_viewer"].includes(
                  active.role,
                ) && (
                  <>
                    <button
                      className={`nav-primary ${overview ? "active" : ""}`}
                      aria-current={overview ? "page" : undefined}
                      onClick={() => navigate("overview")}
                    >
                      <LayoutDashboard size={18} /> Overview
                    </button>
                    <button
                      className={`nav-primary ${properties ? "active" : ""}`}
                      aria-current={properties ? "page" : undefined}
                      onClick={() => navigate("properties")}
                    >
                      <Building2 size={18} /> Properties
                    </button>
                    <button
                      className={`nav-secondary ${inventory ? "active" : ""}`}
                      aria-current={inventory ? "page" : undefined}
                      onClick={() => navigate("inventory")}
                    >
                      <Package size={18} /> Inventory
                    </button>
                  </>
                )}
              {active &&
                !["cleaner", "maintenance", "owner_viewer"].includes(
                  active.role,
                ) && (
                  <button
                    className={`nav-primary ${stays ? "active" : ""}`}
                    aria-current={stays ? "page" : undefined}
                    onClick={() => navigate("stays")}
                  >
                    <CalendarDays size={18} />
                    <span className="nav-label-wide">Stays &amp; Issues</span>
                    <span className="nav-label-compact">Stays</span>
                  </button>
                )}
              {active?.role !== "maintenance" &&
                active?.role !== "owner_viewer" && (
                  <button
                    className={`nav-primary ${cleaning ? "active" : ""}`}
                    aria-current={cleaning ? "page" : undefined}
                    onClick={() => navigate("cleaning")}
                  >
                    <ClipboardCheck size={18} /> Cleaning
                  </button>
                )}
              {active?.role !== "cleaner" &&
                active?.role !== "owner_viewer" && (
                  <button
                    className={`nav-secondary ${maintenance ? "active" : ""}`}
                    aria-current={maintenance ? "page" : undefined}
                    onClick={() => navigate("maintenance")}
                  >
                    <Wrench size={18} /> Maintenance
                  </button>
                )}
              {active &&
                !["cleaner", "maintenance", "owner_viewer"].includes(
                  active.role,
                ) && (
                  <button
                    className={`nav-secondary ${responsibleStay ? "active" : ""}`}
                    aria-current={responsibleStay ? "page" : undefined}
                    onClick={() => navigate("responsible-stay")}
                  >
                    <Leaf size={18} /> Responsible Stay
                  </button>
                )}
              {active?.role === "owner_viewer" && (
                <button
                  className="active"
                  aria-current="page"
                  onClick={() => setOwnerViewer(true)}
                >
                  <Eye size={18} /> Owner overview
                </button>
              )}
              {active &&
                !["cleaner", "maintenance", "owner_viewer"].includes(
                  active.role,
                ) && (
                  <button
                    className={`nav-secondary ${ownerViewer ? "active" : ""}`}
                    aria-current={ownerViewer ? "page" : undefined}
                    onClick={() => navigate("owner-access")}
                  >
                    <Eye size={18} /> Owner access
                  </button>
                )}
              {active &&
                !["cleaner", "maintenance", "owner_viewer"].includes(
                  active.role,
                ) && (
                  <button
                    className={`nav-secondary ${team ? "active" : ""}`}
                    aria-current={team ? "page" : undefined}
                    onClick={() => navigate("team")}
                  >
                    <UsersRound size={18} /> Team
                  </button>
                )}
              {active &&
                !["cleaner", "maintenance", "owner_viewer"].includes(
                  active.role,
                ) && (
                  <button
                    ref={moreButtonRef}
                    className={`mobile-more-trigger ${["inventory", "maintenance", "responsible-stay", "owner-access", "team"].includes(destination) ? "active" : ""}`}
                    aria-current={
                      [
                        "inventory",
                        "maintenance",
                        "responsible-stay",
                        "owner-access",
                        "team",
                      ].includes(destination)
                        ? "page"
                        : undefined
                    }
                    aria-expanded={moreOpen}
                    aria-controls="mobile-more-menu"
                    onClick={() => setMoreOpen(true)}
                  >
                    <Menu size={18} /> More
                  </button>
                )}
            </nav>
            <div className="sidebar-trust">
              <ShieldCheck size={17} />
              <span>
                Protected workspace<small>Organization-scoped access</small>
              </span>
            </div>
          </aside>
          {moreOpen && (
            <div
              className="mobile-more-backdrop"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  setMoreOpen(false);
                  requestAnimationFrame(() => moreButtonRef.current?.focus());
                }
              }}
            >
              <div
                ref={moreDialogRef}
                id="mobile-more-menu"
                className="mobile-more-sheet"
                role="dialog"
                aria-modal="true"
                aria-labelledby="mobile-more-title"
              >
                <header>
                  <div>
                    <p className="eyebrow">Workspace navigation</p>
                    <h3 id="mobile-more-title">More destinations</h3>
                  </div>
                  <button
                    className="mobile-more-close"
                    aria-label="Close more destinations"
                    onClick={() => {
                      setMoreOpen(false);
                      requestAnimationFrame(() =>
                        moreButtonRef.current?.focus(),
                      );
                    }}
                  >
                    <X size={20} />
                  </button>
                </header>
                <div className="mobile-more-options">
                  <button
                    className={inventory ? "active" : ""}
                    aria-current={inventory ? "page" : undefined}
                    onClick={() => navigate("inventory")}
                  >
                    <Package size={21} />
                    <span>
                      <strong>Inventory</strong>
                      <small>Assets, fixtures and facilities</small>
                    </span>
                  </button>
                  <button
                    className={maintenance ? "active" : ""}
                    aria-current={maintenance ? "page" : undefined}
                    onClick={() => navigate("maintenance")}
                  >
                    <Wrench size={21} />
                    <span>
                      <strong>Maintenance</strong>
                      <small>Faults, repairs and verification</small>
                    </span>
                  </button>
                  <button
                    className={responsibleStay ? "active" : ""}
                    aria-current={responsibleStay ? "page" : undefined}
                    onClick={() => navigate("responsible-stay")}
                  >
                    <Leaf size={21} />
                    <span>
                      <strong>Responsible Stay</strong>
                      <small>Optional guest care pilot</small>
                    </span>
                  </button>
                  <button
                    className={ownerViewer ? "active" : ""}
                    aria-current={ownerViewer ? "page" : undefined}
                    onClick={() => navigate("owner-access")}
                  >
                    <Eye size={21} />
                    <span>
                      <strong>Owner Access</strong>
                      <small>Read-only property oversight</small>
                    </span>
                  </button>
                  <button
                    className={team ? "active" : ""}
                    aria-current={team ? "page" : undefined}
                    onClick={() => navigate("team")}
                  >
                    <UsersRound size={21} />
                    <span>
                      <strong>Team &amp; Invitations</strong>
                      <small>Invite and review individual access</small>
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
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
                        const local = await offlineQueueSummary();
                        if (
                          (local.pending || local.conflicts) &&
                          !window.confirm(
                            `${local.pending + local.conflicts} unsynchronized item${local.pending + local.conflicts === 1 ? "" : "s"} will be removed from this device if you log out. Synchronize or review them first unless you intend to discard this work. Continue?`,
                          )
                        )
                          return;
                        await purgeOfflineAccount();
                        await api("auth/sign-out", {});
                        setUser(null);
                        setActive(null);
                        setMemberships([]);
                        setAuthView("signin");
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
            {active && <OfflineStatus organizationId={active.id} />}
            {error && (
              <p role="alert" className="alert error-alert">
                {error}
              </p>
            )}
            {invitationPreview && invitationToken && (
              <div className="invitation-acceptance-card">
                <div>
                  <p className="eyebrow">Pending invitation</p>
                  <h3>Join {invitationPreview.organizationName}</h3>
                  <p>
                    Accept as {invitationPreview.role.replaceAll("_", " ")}. The
                    approved role and property scope are applied only after this
                    confirmation.
                  </p>
                </div>
                <button
                  className="button primary-button"
                  disabled={busy || invitationPreview.status !== "pending"}
                  onClick={() =>
                    void run(async () => {
                      const result = await api<{ organizationId: string }>(
                        "team-invitations/accept",
                        { token: invitationToken },
                      );
                      setInvitationToken("");
                      sessionStorage.removeItem("stayproof.invitation");
                      setInvitationPreview(null);
                      history.replaceState(
                        null,
                        "",
                        `?organization=${encodeURIComponent(result.organizationId)}`,
                      );
                      await refresh(result.organizationId);
                    })
                  }
                >
                  Accept invitation
                </button>
              </div>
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
            {team && active ? (
              <Team organization={active} />
            ) : responsibleStay && active ? (
              <ResponsibleStay organization={active} />
            ) : ownerViewer && active ? (
              <OwnerViewer organization={active} />
            ) : overview && active ? (
              <Overview
                organization={active}
                navigate={(destination) => {
                  navigate(destination);
                }}
              />
            ) : maintenance && active ? (
              <Maintenance organization={active} />
            ) : stays && active ? (
              <Stays organization={active} />
            ) : cleaning && active ? (
              <Cleaning organization={active} />
            ) : inventory && active ? (
              <Inventory organization={active} />
            ) : properties && active ? (
              <Properties
                organization={active}
                onBack={() => {
                  setProperties(false);
                  setOverview(true);
                }}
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
