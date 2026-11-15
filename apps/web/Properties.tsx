import {
  ArrowLeft,
  BedDouble,
  Building2,
  ChevronRight,
  DoorOpen,
  House,
  Layers,
  MapPin,
  Pencil,
  Plus,
  Search,
  CheckCircle2,
  X,
} from "lucide-react";
import {
  useEffect,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
} from "react";
import type { Membership } from "../api/organizations";

type Location = {
  id: string;
  name: string;
  description?: string;
  city?: string;
  state?: string;
  timezone: string;
  status: string;
  buildingCount?: number;
  unitCount?: number;
};
type Building = {
  id: string;
  name: string;
  description?: string;
  status: string;
};
type Unit = {
  id: string;
  name: string;
  description?: string;
  location_id: string;
  building_id?: string;
  apartment_type: string;
  bedroom_count: number;
  bathroom_count: number;
  status: string;
  location_name?: string;
  building_name?: string;
  rooms?: Room[];
};
type Room = {
  id: string;
  name: string;
  description?: string;
  zone_type?: string;
  status: string;
};
type SharedArea = {
  id: string;
  name: string;
  description?: string;
  building_id?: string;
  area_type?: string;
  status: string;
};
type Hierarchy = Location & {
  buildings: Building[];
  units: Unit[];
  sharedAreas: SharedArea[];
};
type EditableKind = "locations" | "buildings" | "rooms" | "shared-areas";
type EditTarget = {
  kind: EditableKind;
  id: string;
  name: string;
  description?: string;
  status: string;
};

async function portfolio<T>(
  organizationId: string,
  path = "",
  options?: { method?: string; data?: object; key?: string },
) {
  const response = await fetch(
    `/api/organizations/${encodeURIComponent(organizationId)}/portfolio${path}`,
    {
      method: options?.method ?? "GET",
      headers: options?.data
        ? {
            "Content-Type": "application/json",
            ...(options.key && { "Idempotency-Key": options.key }),
          }
        : undefined,
      body: options?.data ? JSON.stringify(options.data) : undefined,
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

function values(form: HTMLFormElement) {
  return Object.fromEntries(new FormData(form));
}

export function Properties({
  organization,
  onBack,
}: {
  organization: Membership;
  onBack: () => void;
}) {
  const [locations, setLocations] = useState<Location[]>([]);
  const [location, setLocation] = useState<Hierarchy | null>(null);
  const [unit, setUnit] = useState<Unit | null>(null);
  const [mode, setMode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);

  async function loadLocations() {
    const result = await portfolio<{ items: Location[] }>(organization.id);
    setLocations(result.items);
    setLoading(false);
  }
  async function openLocation(id: string) {
    setLocation(
      await portfolio<Hierarchy>(organization.id, `/hierarchy/${id}`),
    );
    setUnit(null);
    setMode(null);
  }
  async function openUnit(id: string) {
    setUnit(await portfolio<Unit>(organization.id, `/units/${id}`));
    setMode(null);
  }
  useEffect(() => {
    void loadLocations().catch((err: Error) => setError(err.message));
  }, [organization.id]);

  async function submit(
    event: FormEvent<HTMLFormElement>,
    action: (data: Record<string, FormDataEntryValue>) => Promise<void>,
  ) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action(values(event.currentTarget));
      setMode(null);
      setNotice("Changes saved successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function create(kind: string, data: object) {
    return portfolio<{ id: string }>(organization.id, `/${kind}`, {
      method: "POST",
      data,
      key: crypto.randomUUID(),
    });
  }
  async function addSingle(data: Record<string, FormDataEntryValue>) {
    const site = await create("locations", locationData(data));
    await create("units", unitData(data, site.id));
    await loadLocations();
    await openLocation(site.id);
  }

  async function saveEdit(data: Record<string, FormDataEntryValue>) {
    if (!editTarget) return;
    await portfolio(organization.id, `/${editTarget.kind}/${editTarget.id}`, {
      method: "PATCH",
      data: {
        name: String(data.name),
        description: String(data.description ?? ""),
        status: String(data.status),
      },
    });
    if (location) await openLocation(location.id);
    else await loadLocations();
    setEditTarget(null);
  }

  const filteredLocations = locations.filter((item) =>
    [item.name, item.city, item.state]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const totalUnits = locations.reduce(
    (total, item) => total + Number(item.unitCount ?? 0),
    0,
  );
  const totalBuildings = locations.reduce(
    (total, item) => total + Number(item.buildingCount ?? 0),
    0,
  );

  const breadcrumbs = (
    <nav className="property-breadcrumbs" aria-label="Property hierarchy">
      <button
        onClick={() => {
          setLocation(null);
          setUnit(null);
          setMode(null);
        }}
      >
        <Building2 size={15} /> Properties
      </button>
      {location && (
        <>
          <ChevronRight size={14} />
          <button
            onClick={() => {
              setUnit(null);
              setMode(null);
            }}
          >
            {location.name}
          </button>
        </>
      )}
      {unit && (
        <>
          <ChevronRight size={14} />
          <span>{unit.name}</span>
        </>
      )}
    </nav>
  );

  return (
    <div className="properties-panel">
      <div className="property-topbar">
        <button
          className="icon-button"
          onClick={onBack}
          aria-label="Back to organization"
        >
          <ArrowLeft />
        </button>
        <div>
          <p className="eyebrow">StayProof Verify</p>
          <h3>Properties</h3>
        </div>
      </div>
      {breadcrumbs}
      {error && (
        <p className="alert error-alert" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="alert success-alert" role="status">
          <CheckCircle2 size={17} /> {notice}
        </p>
      )}
      {!location ? (
        <>
          <div className="portfolio-intro">
            <div>
              <p className="eyebrow">Portfolio overview</p>
              <h4>Manage every property from one clear workspace.</h4>
              <p>
                Review your authorized locations, then open a site to manage its
                buildings and apartments.
              </p>
            </div>
            <button
              className="button primary-button"
              onClick={() => setMode("location")}
            >
              <Plus size={17} /> Add location
            </button>
          </div>
          <div className="portfolio-metrics" aria-label="Portfolio totals">
            <article>
              <MapPin />
              <span>
                Locations<strong>{locations.length}</strong>
              </span>
            </article>
            <article>
              <Building2 />
              <span>
                Buildings<strong>{totalBuildings}</strong>
              </span>
            </article>
            <article>
              <House />
              <span>
                Apartments<strong>{totalUnits}</strong>
              </span>
            </article>
          </div>
          <div className="property-actions property-toolbar">
            <button
              className="button secondary-button"
              onClick={() => setMode("single")}
            >
              <House size={17} /> Add a single apartment
            </button>
            <label className="property-search">
              <Search size={17} />
              <span className="sr-only">Search properties</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search locations"
              />
            </label>
          </div>
          {mode === "location" && (
            <LocationForm
              busy={busy}
              onSubmit={(event) =>
                submit(event, async (data) => {
                  await create("locations", locationData(data));
                  await loadLocations();
                })
              }
            />
          )}
          {mode === "single" && (
            <SingleApartmentForm
              busy={busy}
              onSubmit={(event) => submit(event, addSingle)}
            />
          )}
          {loading ? (
            <div className="location-grid" aria-label="Loading properties">
              <div className="property-skeleton" />
              <div className="property-skeleton" />
            </div>
          ) : !locations.length && !mode ? (
            <div className="empty-property">
              <MapPin />
              <h4>No locations yet</h4>
              <p>Add a site or use the single-apartment setup.</p>
            </div>
          ) : (
            <div className="location-grid">
              {filteredLocations.map((item) => (
                <button
                  className="location-card"
                  key={item.id}
                  onClick={() => void openLocation(item.id)}
                >
                  <span className="property-icon">
                    <MapPin />
                  </span>
                  <strong>{item.name}</strong>
                  <span>
                    {[item.city, item.state].filter(Boolean).join(", ") ||
                      "Address can be added later"}
                  </span>
                  <small>
                    {item.buildingCount ?? 0} buildings · {item.unitCount ?? 0}{" "}
                    apartments
                  </small>
                  <ChevronRight />
                </button>
              ))}
            </div>
          )}
        </>
      ) : unit ? (
        <UnitDetail
          unit={unit}
          busy={busy}
          mode={mode}
          setMode={setMode}
          onSubmit={(event) =>
            submit(event, async (data) => {
              await create("rooms", {
                unitId: unit.id,
                name: String(data.name),
                description: String(data.description ?? ""),
                zoneType: String(data.zoneType ?? ""),
              });
              await openUnit(unit.id);
            })
          }
          onEdit={(event) =>
            submit(event, async (data) => {
              await portfolio(organization.id, `/units/${unit.id}`, {
                method: "PATCH",
                data: {
                  name: String(data.name),
                  description: String(data.description ?? ""),
                  status: String(data.status),
                },
              });
              await openUnit(unit.id);
            })
          }
          onEditRoom={(room) => setEditTarget({ kind: "rooms", ...room })}
        />
      ) : (
        <LocationDetail
          location={location}
          mode={mode}
          setMode={setMode}
          busy={busy}
          openUnit={openUnit}
          onEdit={setEditTarget}
          onSubmit={(kind, event) =>
            submit(event, async (data) => {
              if (kind === "buildings")
                await create(kind, {
                  locationId: location.id,
                  name: String(data.name),
                  description: String(data.description ?? ""),
                });
              if (kind === "units")
                await create(kind, unitData(data, location.id));
              if (kind === "shared-areas")
                await create(kind, {
                  locationId: location.id,
                  buildingId: data.buildingId || null,
                  name: String(data.name),
                  description: String(data.description ?? ""),
                  areaType: String(data.areaType ?? ""),
                });
              await openLocation(location.id);
            })
          }
        />
      )}
      {editTarget && (
        <EditDialog
          target={editTarget}
          busy={busy}
          onClose={() => setEditTarget(null)}
          onSubmit={(event) => submit(event, saveEdit)}
        />
      )}
    </div>
  );
}

function locationData(data: Record<string, FormDataEntryValue>) {
  return {
    name: String(data.siteName ?? data.name),
    description: String(data.siteDescription ?? data.description ?? ""),
    addressLine1: String(data.addressLine1 ?? ""),
    city: String(data.city ?? ""),
    state: String(data.state ?? ""),
    country: "NG",
    timezone: "Africa/Lagos",
  };
}
function unitData(
  data: Record<string, FormDataEntryValue>,
  locationId: string,
) {
  return {
    locationId,
    buildingId: data.buildingId || null,
    name: String(data.unitName ?? data.name),
    description: String(data.unitDescription ?? data.description ?? ""),
    apartmentType: String(data.apartmentType),
    customType: String(data.customType ?? "") || undefined,
    bedroomCount: Number(data.bedroomCount),
    bathroomCount: Number(data.bathroomCount),
  };
}

function Input({
  label,
  name,
  ...props
}: { label: string; name: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="property-field">
      <span>{label}</span>
      <input name={name} required {...props} />
    </label>
  );
}
function LocationForm({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form className="property-form" onSubmit={onSubmit}>
      <h4>New location</h4>
      <Input
        label="Location name"
        name="name"
        maxLength={120}
        placeholder="Lekki Phase 1"
      />
      <Input
        label="Address"
        name="addressLine1"
        required={false}
        maxLength={180}
      />
      <div className="field-row">
        <Input label="City" name="city" required={false} maxLength={100} />
        <Input label="State" name="state" required={false} maxLength={100} />
      </div>
      <button disabled={busy} className="button primary-button">
        Create location
      </button>
    </form>
  );
}
function SingleApartmentForm({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form className="property-form" onSubmit={onSubmit}>
      <h4>Add a single apartment</h4>
      <p>A location and standalone apartment will be created together.</p>
      <Input label="Site name" name="siteName" placeholder="Victoria Island" />
      <Input
        label="Apartment name"
        name="unitName"
        placeholder="VI Luxury Suite"
      />
      <ApartmentFields />
      <button disabled={busy} className="button primary-button">
        Create apartment
      </button>
    </form>
  );
}
function ApartmentFields() {
  return (
    <>
      <label className="property-field">
        <span>Apartment type</span>
        <select name="apartmentType" defaultValue="one_bedroom">
          <option value="studio">Studio</option>
          <option value="one_bedroom">One bedroom</option>
          <option value="two_bedrooms">Two bedrooms</option>
          <option value="three_bedrooms">Three bedrooms</option>
          <option value="four_plus_bedrooms">Four or more bedrooms</option>
          <option value="custom">Custom type</option>
        </select>
      </label>
      <Input
        label="Custom type (when selected)"
        name="customType"
        required={false}
        maxLength={80}
      />
      <div className="field-row">
        <Input
          label="Bedrooms"
          name="bedroomCount"
          type="number"
          min={0}
          max={100}
          defaultValue={1}
        />
        <Input
          label="Bathrooms"
          name="bathroomCount"
          type="number"
          min={0}
          max={100}
          step="0.5"
          defaultValue={1}
        />
      </div>
    </>
  );
}

function LocationDetail({
  location,
  mode,
  setMode,
  busy,
  openUnit,
  onSubmit,
  onEdit,
}: {
  location: Hierarchy;
  mode: string | null;
  setMode: (value: string | null) => void;
  busy: boolean;
  openUnit: (id: string) => Promise<void>;
  onSubmit: (kind: string, event: FormEvent<HTMLFormElement>) => void;
  onEdit: (target: EditTarget) => void;
}) {
  return (
    <>
      <div className="detail-heading">
        <span className="property-icon">
          <MapPin />
        </span>
        <div>
          <h4>{location.name}</h4>
          <p>
            {location.description ||
              `${location.city ?? ""} ${location.state ?? ""}`.trim() ||
              "Location details"}
          </p>
        </div>
        <button
          className="icon-button"
          onClick={() =>
            onEdit({
              kind: "locations",
              id: location.id,
              name: location.name,
              description: location.description,
              status: location.status,
            })
          }
          aria-label="Edit location"
        >
          <Pencil />
        </button>
      </div>
      <div className="property-actions">
        <button
          className="button secondary-button"
          onClick={() => setMode("building")}
        >
          <Building2 size={16} /> Add building
        </button>
        <button
          className="button secondary-button"
          onClick={() => setMode("unit")}
        >
          <House size={16} /> Add apartment
        </button>
        <button
          className="button secondary-button"
          onClick={() => setMode("area")}
        >
          <Layers size={16} /> Add shared area
        </button>
      </div>
      {mode === "building" && (
        <form
          className="property-form"
          onSubmit={(event) => onSubmit("buildings", event)}
        >
          <Input label="Building name" name="name" placeholder="Building A" />
          <Input label="Description" name="description" required={false} />
          <button disabled={busy} className="button primary-button">
            Add building
          </button>
        </form>
      )}
      {mode === "unit" && (
        <form
          className="property-form"
          onSubmit={(event) => onSubmit("units", event)}
        >
          <Input label="Apartment name" name="name" placeholder="Flat 102" />
          <label className="property-field">
            <span>Building (optional)</span>
            <select name="buildingId">
              <option value="">Standalone at this location</option>
              {location.buildings
                .filter((b) => b.status === "active")
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
            </select>
          </label>
          <ApartmentFields />
          <button disabled={busy} className="button primary-button">
            Add apartment
          </button>
        </form>
      )}
      {mode === "area" && (
        <form
          className="property-form"
          onSubmit={(event) => onSubmit("shared-areas", event)}
        >
          <Input label="Shared area name" name="name" placeholder="Reception" />
          <Input label="Area type" name="areaType" required={false} />
          <label className="property-field">
            <span>Building (optional)</span>
            <select name="buildingId">
              <option value="">Location-wide</option>
              {location.buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <button disabled={busy} className="button primary-button">
            Add shared area
          </button>
        </form>
      )}
      <section className="hierarchy-section">
        <h5>
          <Building2 /> Buildings
        </h5>
        {location.buildings.map((building) => (
          <div className="hierarchy-group" key={building.id}>
            <div className="hierarchy-group-heading">
              <strong>{building.name}</strong>
              <button
                className="row-action"
                onClick={() => onEdit({ kind: "buildings", ...building })}
                aria-label={`Edit ${building.name}`}
              >
                <Pencil />
              </button>
            </div>
            {location.units
              .filter((item) => item.building_id === building.id)
              .map((item) => (
                <button key={item.id} onClick={() => void openUnit(item.id)}>
                  <House />
                  {item.name}
                  <ChevronRight />
                </button>
              ))}
          </div>
        ))}
      </section>
      <section className="hierarchy-section">
        <h5>
          <House /> Standalone apartments
        </h5>
        {location.units
          .filter((item) => !item.building_id)
          .map((item) => (
            <button key={item.id} onClick={() => void openUnit(item.id)}>
              <House />
              {item.name}
              <ChevronRight />
            </button>
          ))}
      </section>
      <section className="hierarchy-section">
        <h5>
          <Layers /> Shared areas
        </h5>
        {location.sharedAreas.map((area) => (
          <div className="static-row" key={area.id}>
            <Layers />
            {area.name}
            <button
              className="row-action"
              onClick={() => onEdit({ kind: "shared-areas", ...area })}
              aria-label={`Edit ${area.name}`}
            >
              <Pencil />
            </button>
          </div>
        ))}
      </section>
    </>
  );
}

function UnitDetail({
  unit,
  busy,
  mode,
  setMode,
  onSubmit,
  onEdit,
  onEditRoom,
}: {
  unit: Unit;
  busy: boolean;
  mode: string | null;
  setMode: (value: string | null) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onEdit: (event: FormEvent<HTMLFormElement>) => void;
  onEditRoom: (room: Room) => void;
}) {
  return (
    <>
      <div className="detail-heading">
        <span className="property-icon">
          <House />
        </span>
        <div>
          <h4>{unit.name}</h4>
          <p>
            {unit.building_name
              ? `${unit.location_name} · ${unit.building_name}`
              : `${unit.location_name} · Standalone apartment`}
          </p>
        </div>
        <button
          className="icon-button"
          onClick={() => setMode("edit")}
          aria-label="Edit apartment details"
        >
          <Pencil />
        </button>
      </div>
      <div className="unit-facts">
        <span>
          <BedDouble /> {unit.bedroom_count} bedrooms
        </span>
        <span>{unit.bathroom_count} bathrooms</span>
        <span>{unit.apartment_type.replaceAll("_", " ")}</span>
      </div>
      <button
        className="button secondary-button"
        onClick={() => setMode("room")}
      >
        <DoorOpen size={16} /> Add room or zone
      </button>
      {mode === "edit" && (
        <form className="property-form" onSubmit={onEdit}>
          <Input label="Apartment name" name="name" defaultValue={unit.name} />
          <Input
            label="Description"
            name="description"
            required={false}
            defaultValue={unit.description ?? ""}
          />
          <label className="property-field">
            <span>Status</span>
            <select name="status" defaultValue={unit.status}>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </label>
          <p>
            Location and building placement cannot be changed in this phase.
          </p>
          <button disabled={busy} className="button primary-button">
            Save changes
          </button>
        </form>
      )}
      {mode === "room" && (
        <form className="property-form" onSubmit={onSubmit}>
          <Input
            label="Room or zone name"
            name="name"
            placeholder="Living Room"
          />
          <Input
            label="Zone type"
            name="zoneType"
            required={false}
            placeholder="Living area"
          />
          <Input label="Description" name="description" required={false} />
          <button disabled={busy} className="button primary-button">
            Add room
          </button>
        </form>
      )}
      <section className="hierarchy-section">
        <h5>
          <DoorOpen /> Rooms and zones
        </h5>
        {unit.rooms?.length ? (
          unit.rooms.map((room) => (
            <div className="static-row" key={room.id}>
              <DoorOpen />
              {room.name}
              <span>{room.zone_type}</span>
              <button
                className="row-action"
                onClick={() => onEditRoom(room)}
                aria-label={`Edit ${room.name}`}
              >
                <Pencil />
              </button>
            </div>
          ))
        ) : (
          <p className="muted-copy">No rooms registered yet.</p>
        )}
      </section>
    </>
  );
}

function EditDialog({
  target,
  busy,
  onClose,
  onSubmit,
}: {
  target: EditTarget;
  busy: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);
  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        className="edit-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-dialog-title"
      >
        <header>
          <div>
            <p className="eyebrow">Property details</p>
            <h4 id="edit-dialog-title">
              Edit{" "}
              {target.kind
                .replace("shared-areas", "shared area")
                .replace(/s$/, "")}
            </h4>
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Close edit dialog"
          >
            <X />
          </button>
        </header>
        <form className="property-form dialog-form" onSubmit={onSubmit}>
          <Input
            label="Name"
            name="name"
            defaultValue={target.name}
            maxLength={120}
            autoFocus
          />
          <Input
            label="Description"
            name="description"
            required={false}
            defaultValue={target.description ?? ""}
            maxLength={500}
          />
          <label className="property-field">
            <span>Status</span>
            <select name="status" defaultValue={target.status}>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
            <small>
              Archived records remain available in history and can be restored.
            </small>
          </label>
          <div className="dialog-actions">
            <button
              type="button"
              className="button secondary-button"
              onClick={onClose}
            >
              Cancel
            </button>
            <button disabled={busy} className="button primary-button">
              {busy ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
