import {
  Clock3,
  Mail,
  Pencil,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  UserMinus,
  X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { Membership } from "../api/organizations";

type Role = "cleaner" | "maintenance" | "owner_viewer";
type Scope = { locationIds: string[]; unitIds: string[] };
type Invitation = {
  id: string;
  email: string;
  role: Role;
  scope: Scope;
  effectiveStatus:
    "pending" | "delivery_failed" | "accepted" | "revoked" | "expired";
  expiresAt: string;
  createdAt: string;
  deliveredAt: string | null;
  acceptedAt: string | null;
  revokedAt: string | null;
  resendCount: number;
  invitedByName: string;
};
type TeamMember = {
  id: string;
  name: string;
  email: string;
  role: Role;
  scope: string | null;
  locationIds: string[];
  unitIds: string[];
};
type TeamData = {
  locations: { id: string; name: string }[];
  units: {
    id: string;
    name: string;
    locationId: string;
    locationName: string;
  }[];
  invitations: Invitation[];
  team: TeamMember[];
  configuration: {
    deliveryEnabled: boolean;
    locationManagerRoleDeferred: boolean;
  };
};
type Event = { action: string; createdAt: string; actorName: string | null };

const roleLabels: Record<Role, string> = {
  cleaner: "Cleaner",
  maintenance: "Maintenance technician",
  owner_viewer: "Property Owner Viewer",
};

async function request<T>(url: string, data?: object): Promise<T> {
  const response = await fetch(url, {
    ...(data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {}),
  });
  const body = (await response.json()) as T & { error?: string };
  if (!response.ok)
    throw new Error(body.error ?? "The request could not be completed.");
  return body;
}

function date(value: string | null) {
  return value
    ? new Intl.DateTimeFormat("en-NG", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Africa/Lagos",
      }).format(new Date(value))
    : "—";
}

export function Team({ organization }: { organization: Membership }) {
  const base = `/api/organizations/${encodeURIComponent(organization.id)}/team-invitations`;
  const [data, setData] = useState<TeamData | null>(null);
  const [role, setRole] = useState<Role>("cleaner");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [history, setHistory] = useState<Record<string, Event[]>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [staffScope, setStaffScope] = useState<string[]>([]);

  async function load() {
    setData(await request<TeamData>(base));
  }
  useEffect(() => {
    load().catch((value) =>
      setError(
        value instanceof Error ? value.message : "Could not load team access.",
      ),
    );
  }, [organization.id]);

  function changeRole(value: Role) {
    setRole(value);
    setSelected([]);
  }

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (value) {
      setError(value instanceof Error ? value.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = new FormData(form).get("email")?.toString() ?? "";
    void act(async () => {
      await request(base, {
        email,
        role,
        locationIds: role === "owner_viewer" ? [] : selected,
        unitIds: role === "owner_viewer" ? selected : [],
      });
      form.reset();
      setSelected([]);
      setNotice(
        "Invitation sent. Access remains inactive until the recipient verifies their email and accepts.",
      );
      await load();
    });
  }

  const options = role === "owner_viewer" ? data?.units : data?.locations;

  return (
    <section className="team-workspace" aria-labelledby="team-title">
      <header className="section-heading">
        <div>
          <p className="eyebrow">Team &amp; invitations</p>
          <h2 id="team-title">Individual access, without shared logins</h2>
          <p>
            Invite field workers and read-only property owners with only the
            scope they need.
          </p>
        </div>
        <button
          className="button secondary-button"
          disabled={busy}
          onClick={() => void act(load)}
        >
          <RefreshCw size={17} /> Refresh
        </button>
      </header>

      {error && (
        <p className="alert error-alert" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="alert success-alert" role="status">
          {notice}
        </p>
      )}
      {data && !data.configuration.deliveryEnabled && (
        <div className="team-configuration-alert" role="status">
          <Mail size={20} />
          <div>
            <strong>Invitation email is not configured</strong>
            <p>
              Add a verified sender domain and explicitly enable invitation
              delivery. No invitation or access link will be created until then.
            </p>
          </div>
        </div>
      )}

      <div className="team-layout">
        <form className="team-invite-card" onSubmit={submit}>
          <div className="card-heading">
            <UserPlus size={20} />
            <div>
              <h3>Invite a team member</h3>
              <p>Access begins only after verified acceptance.</p>
            </div>
          </div>
          <label className="field">
            <span>Email address</span>
            <span className="input-wrap">
              <Mail size={18} />
              <input
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
                placeholder="person@example.com"
                required
              />
            </span>
          </label>
          <label className="field">
            <span>Role</span>
            <span className="input-wrap">
              <ShieldCheck size={18} />
              <select
                value={role}
                onChange={(event) => changeRole(event.target.value as Role)}
              >
                <option value="cleaner">Cleaner</option>
                <option value="maintenance">Maintenance technician</option>
                <option value="owner_viewer">Property Owner Viewer</option>
              </select>
            </span>
          </label>
          <fieldset className="team-scope-picker">
            <legend>
              {role === "owner_viewer"
                ? "Authorized apartments"
                : "Authorized locations"}
            </legend>
            <p>
              {role === "cleaner"
                ? "Cleaners still see only jobs assigned to them."
                : role === "maintenance"
                  ? "Technicians see assigned work and equipment in these locations."
                  : "Owner Viewers receive read-only access only to selected apartments."}
            </p>
            <div>
              {options?.map((option) => (
                <label key={option.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(option.id)}
                    onChange={(event) =>
                      setSelected((current) =>
                        event.target.checked
                          ? [...current, option.id]
                          : current.filter((id) => id !== option.id),
                      )
                    }
                  />
                  <span>
                    <strong>{option.name}</strong>
                    {"locationName" in option && (
                      <small>{String(option.locationName)}</small>
                    )}
                  </span>
                </label>
              ))}
              {!options?.length && (
                <p className="empty-inline">
                  Create an active{" "}
                  {role === "owner_viewer" ? "apartment" : "location"} first.
                </p>
              )}
            </div>
          </fieldset>
          <button
            className="button primary-button"
            disabled={
              busy ||
              !data?.configuration.deliveryEnabled ||
              selected.length === 0
            }
          >
            <Mail size={17} /> {busy ? "Sending…" : "Send secure invitation"}
          </button>
          {data?.configuration.locationManagerRoleDeferred && (
            <small className="team-deferred">
              Location Manager invitations are deferred until the membership
              transition can be made atomic without widening access.
            </small>
          )}
        </form>

        <section
          className="team-list-card"
          aria-labelledby="current-team-title"
        >
          <div className="card-heading">
            <ShieldCheck size={20} />
            <div>
              <h3 id="current-team-title">Current team</h3>
              <p>Active role-specific access.</p>
            </div>
          </div>
          <div className="team-member-list">
            {data?.team.map((member) => {
              const memberKey = `${member.role}-${member.id}`;
              const staffOptions =
                member.role === "owner_viewer" ? data.units : data.locations;
              return (
                <article key={memberKey}>
                  <span className="team-avatar" aria-hidden="true">
                    {member.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div>
                    <strong>{member.name}</strong>
                    <span>{member.email}</span>
                    <small>
                      {roleLabels[member.role]}
                      {member.scope
                        ? ` · ${member.scope}`
                        : " · Assigned jobs only"}
                    </small>
                  </div>
                  <div className="team-member-actions">
                    <button
                      className="button secondary-button"
                      disabled={busy}
                      onClick={() => {
                        setEditing(memberKey);
                        setStaffScope(
                          member.role === "owner_viewer"
                            ? member.unitIds
                            : member.locationIds,
                        );
                      }}
                    >
                      <Pencil size={15} /> Change access
                    </button>
                    <button
                      className="button danger-button"
                      disabled={busy}
                      onClick={() => {
                        if (
                          !window.confirm(
                            `Deactivate ${member.name}'s ${roleLabels[member.role]} access? Historical work will be preserved.`,
                          )
                        )
                          return;
                        void act(async () => {
                          await request(
                            `/api/organizations/${encodeURIComponent(organization.id)}/team-members/${encodeURIComponent(member.id)}/deactivate`,
                            { role: member.role },
                          );
                          setNotice(
                            "Team access deactivated. Existing sessions are denied on their next request.",
                          );
                          await load();
                        });
                      }}
                    >
                      <UserMinus size={15} /> Deactivate
                    </button>
                  </div>
                  {editing === memberKey && (
                    <div className="team-member-editor">
                      <strong>
                        {member.role === "owner_viewer"
                          ? "Authorized apartments"
                          : "Authorized locations"}
                      </strong>
                      {staffOptions.map((option) => (
                        <label key={option.id}>
                          <input
                            type="checkbox"
                            checked={staffScope.includes(option.id)}
                            onChange={(event) =>
                              setStaffScope((current) =>
                                event.target.checked
                                  ? [...current, option.id]
                                  : current.filter((id) => id !== option.id),
                              )
                            }
                          />
                          <span>{option.name}</span>
                        </label>
                      ))}
                      <div className="table-actions">
                        <button
                          className="button primary-button"
                          disabled={busy || !staffScope.length}
                          onClick={() => {
                            if (
                              !window.confirm(
                                "Apply this access-scope change now?",
                              )
                            )
                              return;
                            void act(async () => {
                              await request(
                                `/api/organizations/${encodeURIComponent(organization.id)}/team-members/${encodeURIComponent(member.id)}/access`,
                                {
                                  role: member.role,
                                  locationIds:
                                    member.role === "owner_viewer"
                                      ? []
                                      : staffScope,
                                  unitIds:
                                    member.role === "owner_viewer"
                                      ? staffScope
                                      : [],
                                },
                              );
                              setEditing(null);
                              setNotice("Team access scope updated.");
                              await load();
                            });
                          }}
                        >
                          Save access
                        </button>
                        <button
                          className="button secondary-button"
                          onClick={() => setEditing(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
            {data && !data.team.length && (
              <div className="empty-team">
                <UserPlus size={28} />
                <strong>No team access yet</strong>
                <p>Verified, accepted team members will appear here.</p>
              </div>
            )}
          </div>
        </section>
      </div>

      <section
        className="invitation-register"
        aria-labelledby="invitation-register-title"
      >
        <div className="card-heading">
          <Clock3 size={20} />
          <div>
            <h3 id="invitation-register-title">Invitation activity</h3>
            <p>Pending, accepted, expired, failed and revoked invitations.</p>
          </div>
        </div>
        <div className="invitation-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Recipient</th>
                <th>Role</th>
                <th>Status</th>
                <th>Expires</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data?.invitations.map((invitation) => (
                <tr key={invitation.id}>
                  <td>
                    <strong>{invitation.email}</strong>
                    <small>Invited by {invitation.invitedByName}</small>
                  </td>
                  <td>{roleLabels[invitation.role]}</td>
                  <td>
                    <span
                      className={`status-badge ${invitation.effectiveStatus}`}
                    >
                      {invitation.effectiveStatus.replaceAll("_", " ")}
                    </span>
                  </td>
                  <td>{date(invitation.expiresAt)}</td>
                  <td>
                    <div className="table-actions">
                      {(["pending", "delivery_failed"] as const).includes(
                        invitation.effectiveStatus as
                          "pending" | "delivery_failed",
                      ) && (
                        <>
                          <button
                            disabled={
                              busy || !data.configuration.deliveryEnabled
                            }
                            onClick={() =>
                              void act(async () => {
                                await request(
                                  `${base}/${invitation.id}/resend`,
                                  {},
                                );
                                setNotice(
                                  "Invitation resent with a new single-use link.",
                                );
                                await load();
                              })
                            }
                          >
                            <RefreshCw size={15} /> Resend
                          </button>
                          <button
                            disabled={busy}
                            onClick={() =>
                              void act(async () => {
                                await request(
                                  `${base}/${invitation.id}/revoke`,
                                  {},
                                );
                                setNotice("Invitation revoked.");
                                await load();
                              })
                            }
                          >
                            <X size={15} /> Revoke
                          </button>
                        </>
                      )}
                      <button
                        onClick={() =>
                          void act(async () => {
                            const items = await request<Event[]>(
                              `${base}/${invitation.id}/history`,
                            );
                            setHistory((current) => ({
                              ...current,
                              [invitation.id]: items,
                            }));
                          })
                        }
                      >
                        <Clock3 size={15} /> History
                      </button>
                    </div>
                    {history[invitation.id] && (
                      <ol className="invitation-history">
                        {history[invitation.id].map((item, index) => (
                          <li key={`${item.createdAt}-${index}`}>
                            <strong>{item.action.replaceAll("_", " ")}</strong>
                            <span>
                              {item.actorName ?? "System"} ·{" "}
                              {date(item.createdAt)}
                            </span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </td>
                </tr>
              ))}
              {data && !data.invitations.length && (
                <tr>
                  <td colSpan={5} className="empty-table">
                    No invitations have been created.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}
