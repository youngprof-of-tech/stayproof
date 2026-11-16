import {
  Archive,
  Building2,
  ClipboardCheck,
  DoorOpen,
  Gamepad2,
  MapPin,
  Package,
  Pencil,
  Plus,
  Search,
  Wrench,
  Zap,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { Membership } from "../api/organizations";

type Kind =
  | "asset"
  | "fixture"
  | "condition"
  | "consumable"
  | "operational_check"
  | "facility";
type Item = {
  id: string;
  kind: Kind;
  name: string;
  category: string;
  description?: string;
  status: string;
  version: number;
  locationId: string;
  locationName: string;
  placementName: string;
  quantity?: number;
  serviceLinks?: {
    id: string;
    targetName: string;
    targetType: string;
    targetId: string;
  }[];
};
type Location = { id: string; name: string };
type Hierarchy = Location & {
  buildings: { id: string; name: string }[];
  units: { id: string; name: string }[];
  sharedAreas: { id: string; name: string }[];
};
type Unit = { id: string; rooms: { id: string; name: string }[] };
type NamedNode = { id: string; name: string };
type ServiceLink = {
  id: string;
  targetName: string;
  targetType: string;
  targetId: string;
};

const kinds: {
  value: Kind;
  label: string;
  example: string;
  icon: typeof Package;
}[] = [
  {
    value: "asset",
    label: "Movable asset",
    example: "PlayStation 5 or television",
    icon: Gamepad2,
  },
  {
    value: "fixture",
    label: "Fixture or fitting",
    example: "Mirror or door handle",
    icon: DoorOpen,
  },
  {
    value: "condition",
    label: "Condition subject",
    example: "Bedroom wall or countertop",
    icon: ClipboardCheck,
  },
  {
    value: "consumable",
    label: "Consumable definition",
    example: "Toilet paper or bottled water",
    icon: Package,
  },
  {
    value: "operational_check",
    label: "Operational check",
    example: "Wi-Fi working or water available",
    icon: Zap,
  },
  {
    value: "facility",
    label: "Shared facility",
    example: "Generator or water pump",
    icon: Wrench,
  },
];

async function call<T>(
  organizationId: string,
  path = "",
  options?: { method?: string; data?: object; key?: string },
) {
  const response = await fetch(
    `/api/organizations/${encodeURIComponent(organizationId)}/${path}`,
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

export function Inventory({ organization }: { organization: Membership }) {
  const [items, setItems] = useState<Item[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [hierarchy, setHierarchy] = useState<Hierarchy | null>(null);
  const [unit, setUnit] = useState<Unit | null>(null);
  const [selected, setSelected] = useState<Item | null>(null);
  const [mode, setMode] = useState<"list" | "add" | "edit">("list");
  const [kind, setKind] = useState<Kind>("asset");
  const [locationId, setLocationId] = useState("");
  const [placementType, setPlacementType] = useState("unit");
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    const filter = new URLSearchParams({
      ...(kindFilter && { kind: kindFilter }),
    });
    const [inventory, portfolio] = await Promise.all([
      call<{ items: Item[] }>(organization.id, `inventory?${filter}`),
      call<{ items: Location[] }>(organization.id, "portfolio"),
    ]);
    setItems(inventory.items);
    setLocations(portfolio.items);
  }
  useEffect(() => {
    void load().catch((reason: Error) => setError(reason.message));
  }, [organization.id, kindFilter]);

  async function chooseLocation(id: string) {
    setLocationId(id);
    setHierarchy(
      id
        ? await call<Hierarchy>(organization.id, `portfolio/hierarchy/${id}`)
        : null,
    );
    setUnit(null);
  }
  async function chooseUnit(id: string) {
    setUnit(
      id ? await call<Unit>(organization.id, `portfolio/units/${id}`) : null,
    );
  }
  async function open(id: string) {
    setSelected(await call<Item>(organization.id, `inventory/${id}`));
    setMode("list");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const placement = {
        locationId,
        type: placementType,
        ...(placementType !== "location" && {
          targetId: String(data.targetId),
        }),
        note: String(data.placementNote ?? ""),
      };
      const common = {
        kind,
        name: String(data.name),
        category: String(data.category),
        description: String(data.description ?? ""),
        placement,
      };
      let details: object;
      if (kind === "asset")
        details = {
          brand: String(data.brand ?? ""),
          model: String(data.model ?? ""),
          serialNumber: String(data.serialNumber ?? ""),
          internalReference: String(data.internalReference ?? ""),
          quantity: Number(data.quantity),
          initialCondition: String(data.expectedCondition ?? ""),
        };
      else if (kind === "fixture")
        details = {
          expectedCondition: String(data.expectedCondition ?? ""),
          quantity: Number(data.quantity),
        };
      else if (kind === "condition")
        details = { expectedCondition: String(data.expectedCondition) };
      else if (kind === "consumable")
        details = {
          unitOfMeasure: String(data.unitOfMeasure),
          expectedQuantity: Number(data.expectedQuantity),
        };
      else if (kind === "operational_check")
        details = {
          expectedState: String(data.expectedState),
          instructions: String(data.instructions ?? ""),
        };
      else
        details = {
          brand: String(data.brand ?? ""),
          model: String(data.model ?? ""),
          serialNumber: String(data.serialNumber ?? ""),
          expectedCondition: String(data.expectedCondition ?? ""),
        };
      const result = await call<{ id: string }>(organization.id, "inventory", {
        method: "POST",
        data: { ...common, ...details },
        key: crypto.randomUUID(),
      });
      await load();
      await open(result.id);
      setNotice("Inventory item registered.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await call(organization.id, `inventory/${selected.id}`, {
        method: "PATCH",
        data: {
          name: String(data.name),
          category: String(data.category),
          description: String(data.description ?? ""),
          status: String(data.status),
          version: selected.version,
        },
      });
      await load();
      await open(selected.id);
      setNotice("Inventory item updated.");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Refresh and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function link(targetId: string) {
    if (!selected) return;
    await call(organization.id, `inventory/${selected.id}/service-links`, {
      method: "POST",
      data: { targetType: "unit", targetId },
      key: crypto.randomUUID(),
    });
    await open(selected.id);
    setNotice("Apartment linked to this facility.");
  }

  const filtered = items.filter((item) =>
    `${item.name} ${item.category} ${item.placementName}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const activeCount = items.filter((item) => item.status === "active").length;
  const facilityCount = items.filter(
    (item) => item.kind === "facility" && item.status === "active",
  ).length;

  return (
    <section className="inventory-panel" aria-labelledby="inventory-title">
      <header className="portfolio-header">
        <div>
          <p className="eyebrow">Verify inventory</p>
          <h3 id="inventory-title">Inventory</h3>
          <p>
            Persistent assets, fixtures, conditions and shared facilities for{" "}
            {organization.name}.
          </p>
        </div>
        <button
          className="button primary-button"
          onClick={() => {
            setSelected(null);
            setMode("add");
          }}
        >
          <Plus size={17} /> Add item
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
      {mode === "add" ? (
        <InventoryForm
          {...{
            kind,
            setKind,
            locations,
            hierarchy,
            unit,
            locationId,
            placementType,
            setPlacementType,
            chooseLocation,
            chooseUnit,
            submit,
            busy,
          }}
          onCancel={() => setMode("list")}
        />
      ) : mode === "edit" && selected ? (
        <form className="inventory-form" onSubmit={save}>
          <h4>Edit inventory record</h4>
          <label>
            Name
            <input name="name" defaultValue={selected.name} required />
          </label>
          <label>
            Category
            <input name="category" defaultValue={selected.category} required />
          </label>
          <label>
            Description
            <textarea name="description" defaultValue={selected.description} />
          </label>
          <label>
            Status
            <select name="status" defaultValue={selected.status}>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
              <option value="retired">Retired</option>
            </select>
          </label>
          <div className="form-actions">
            <button
              type="button"
              className="button secondary-button"
              onClick={() => setMode("list")}
            >
              Cancel
            </button>
            <button disabled={busy} className="button primary-button">
              Save changes
            </button>
          </div>
        </form>
      ) : selected ? (
        <InventoryDetail
          item={selected}
          hierarchy={hierarchy}
          locations={locations}
          onEdit={() => setMode("edit")}
          onBack={() => setSelected(null)}
          onChooseLocation={chooseLocation}
          onLink={link}
        />
      ) : (
        <>
          <div className="inventory-metrics">
            <article>
              <Package />
              <span>
                <strong>{activeCount}</strong>Active records
              </span>
            </article>
            <article>
              <Wrench />
              <span>
                <strong>{facilityCount}</strong>Shared facilities
              </span>
            </article>
            <article>
              <MapPin />
              <span>
                <strong>
                  {new Set(items.map((item) => item.locationId)).size}
                </strong>
                Locations represented
              </span>
            </article>
          </div>
          <div className="inventory-toolbar">
            <label>
              <Search size={17} />
              <input
                aria-label="Search inventory"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search name, category or placement"
              />
            </label>
            <select
              aria-label="Filter by inventory type"
              value={kindFilter}
              onChange={(event) => setKindFilter(event.target.value)}
            >
              <option value="">All types</option>
              {kinds.map((entry) => (
                <option key={entry.value} value={entry.value}>
                  {entry.label}
                </option>
              ))}
            </select>
          </div>
          {filtered.length ? (
            <div className="inventory-list">
              {filtered.map((item) => {
                const definition = kinds.find(
                  (entry) => entry.value === item.kind,
                )!;
                const Icon = definition.icon;
                return (
                  <button key={item.id} onClick={() => void open(item.id)}>
                    <span className="inventory-kind-icon">
                      <Icon />
                    </span>
                    <span>
                      <strong>{item.name}</strong>
                      <small>
                        {definition.label} · {item.category}
                      </small>
                    </span>
                    <span className="inventory-placement">
                      <MapPin /> {item.placementName}
                    </span>
                    <span className={`status-chip ${item.status}`}>
                      {item.status}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="property-empty">
              <Package />
              <h4>No inventory records yet</h4>
              <p>
                Register a durable item once, then keep that identity for future
                observations and history.
              </p>
              <button
                className="button primary-button"
                onClick={() => setMode("add")}
              >
                <Plus size={16} /> Add the first item
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

type InventoryFormProps = {
  kind: Kind;
  setKind: (kind: Kind) => void;
  locations: Location[];
  hierarchy: Hierarchy | null;
  unit: Unit | null;
  locationId: string;
  placementType: string;
  setPlacementType: (type: string) => void;
  chooseLocation: (id: string) => Promise<void>;
  chooseUnit: (id: string) => Promise<void>;
  submit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  busy: boolean;
  onCancel: () => void;
};

function InventoryForm(props: InventoryFormProps) {
  const {
    kind,
    setKind,
    locations,
    hierarchy,
    unit,
    locationId,
    placementType,
    setPlacementType,
    chooseLocation,
    chooseUnit,
    submit,
    busy,
    onCancel,
  } = props;
  const options =
    placementType === "building"
      ? hierarchy?.buildings
      : placementType === "unit"
        ? hierarchy?.units
        : placementType === "shared_area"
          ? hierarchy?.sharedAreas
          : placementType === "room"
            ? unit?.rooms
            : [];
  return (
    <form className="inventory-form" onSubmit={submit}>
      <div className="form-heading compact">
        <h4>Register inventory</h4>
        <p>
          Choose a type, physical placement and only the details that apply.
        </p>
      </div>
      <fieldset className="kind-picker">
        <legend>1. Inventory type</legend>
        {kinds.map((entry) => {
          const Icon = entry.icon;
          return (
            <label
              key={entry.value}
              className={kind === entry.value ? "selected" : ""}
            >
              <input
                type="radio"
                name="kindChoice"
                value={entry.value}
                checked={kind === entry.value}
                onChange={() => setKind(entry.value)}
              />
              <Icon />
              <span>
                <strong>{entry.label}</strong>
                <small>{entry.example}</small>
              </span>
            </label>
          );
        })}
      </fieldset>
      <div className="field-row">
        <label>
          2. Location
          <select
            required
            value={locationId}
            onChange={(event) => void chooseLocation(event.target.value)}
          >
            <option value="">Choose location</option>
            {locations.map((item: Location) => (
              <option value={item.id} key={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Physical placement
          <select
            value={placementType}
            onChange={(event) => {
              setPlacementType(event.target.value);
              if (event.target.value !== "room") props.chooseUnit("");
            }}
          >
            <option value="location">Location level</option>
            <option value="building">Building</option>
            <option value="unit">Apartment</option>
            <option value="room">Room or zone</option>
            <option value="shared_area">Shared area</option>
          </select>
        </label>
      </div>
      {placementType === "room" && (
        <label>
          Apartment
          <select
            onChange={(event) => void chooseUnit(event.target.value)}
            required
          >
            <option value="">Choose apartment</option>
            {hierarchy?.units.map((item) => (
              <option value={item.id} key={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {placementType !== "location" && (
        <label>
          Placement
          <select
            name="targetId"
            required
            disabled={!locationId || (placementType === "room" && !unit)}
          >
            <option value="">Choose placement</option>
            {options?.map((item: NamedNode) => (
              <option value={item.id} key={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Placement note (optional)
        <input
          name="placementNote"
          maxLength={180}
          placeholder="For example: media console or generator enclosure"
        />
      </label>
      <h5>3. Item details</h5>
      <div className="field-row">
        <label>
          Name
          <input
            name="name"
            required
            maxLength={120}
            placeholder={kinds.find((entry) => entry.value === kind)?.example}
          />
        </label>
        <label>
          Category
          <input
            name="category"
            required
            maxLength={120}
            placeholder={
              kind === "facility" ? "Power equipment" : "Electronics"
            }
          />
        </label>
      </div>
      <label>
        Description (optional)
        <textarea name="description" maxLength={500} />
      </label>
      {(kind === "asset" || kind === "facility") && (
        <div className="field-row">
          <label>
            Brand (optional)
            <input name="brand" maxLength={100} />
          </label>
          <label>
            Model (optional)
            <input name="model" maxLength={100} />
          </label>
        </div>
      )}
      {(kind === "asset" || kind === "facility") && (
        <div className="field-row">
          <label>
            Serial number (optional)
            <input name="serialNumber" maxLength={160} />
          </label>
          {kind === "asset" && (
            <label>
              Internal reference (optional)
              <input name="internalReference" maxLength={100} />
            </label>
          )}
        </div>
      )}
      {(kind === "asset" || kind === "fixture") && (
        <label>
          Quantity
          <input
            name="quantity"
            type="number"
            min={1}
            max={10000}
            defaultValue={1}
            required
          />
        </label>
      )}
      {(["asset", "fixture", "condition", "facility"] as string[]).includes(
        kind,
      ) && (
        <label>
          Expected or initial condition
          {kind === "condition" ? "" : " (optional)"}
          <textarea
            name="expectedCondition"
            required={kind === "condition"}
            maxLength={500}
          />
        </label>
      )}
      {kind === "consumable" && (
        <div className="field-row">
          <label>
            Unit of measurement
            <input
              name="unitOfMeasure"
              required
              placeholder="rolls, bottles, litres"
            />
          </label>
          <label>
            Expected quantity / par level
            <input
              name="expectedQuantity"
              type="number"
              min={0}
              max={1000000}
              step="0.01"
              required
            />
          </label>
        </div>
      )}
      {kind === "operational_check" && (
        <>
          <label>
            Expected state
            <input
              name="expectedState"
              required
              placeholder="Connected and available to guests"
            />
          </label>
          <label>
            Instructions (optional)
            <textarea name="instructions" maxLength={500} />
          </label>
        </>
      )}
      <div className="form-actions">
        <button
          type="button"
          className="button secondary-button"
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          disabled={busy || !locationId}
          className="button primary-button"
        >
          Review and save
        </button>
      </div>
    </form>
  );
}

type InventoryDetailProps = {
  item: Item;
  hierarchy: Hierarchy | null;
  locations: Location[];
  onEdit: () => void;
  onBack: () => void;
  onChooseLocation: (id: string) => Promise<void>;
  onLink: (id: string) => Promise<void>;
};

function InventoryDetail({
  item,
  hierarchy,
  locations,
  onEdit,
  onBack,
  onChooseLocation,
  onLink,
}: InventoryDetailProps) {
  const linked = new Set(item.serviceLinks?.map((link) => link.targetId));
  return (
    <div className="inventory-detail">
      <button className="text-button" onClick={onBack}>
        ← Inventory overview
      </button>
      <header>
        <span className="inventory-kind-icon">
          <Package />
        </span>
        <div>
          <p className="eyebrow">
            {kinds.find((entry) => entry.value === item.kind)?.label}
          </p>
          <h4>{item.name}</h4>
          <p>
            {item.category} · {item.placementName}
          </p>
        </div>
        <button className="button secondary-button" onClick={onEdit}>
          <Pencil size={16} /> Edit
        </button>
      </header>
      <dl>
        <div>
          <dt>Status</dt>
          <dd>{item.status}</dd>
        </div>
        <div>
          <dt>Location</dt>
          <dd>{item.locationName}</dd>
        </div>
        <div>
          <dt>Physical placement</dt>
          <dd>{item.placementName}</dd>
        </div>
        <div>
          <dt>Stable record ID</dt>
          <dd className="mono">{item.id}</dd>
        </div>
      </dl>
      {item.description && <p>{item.description}</p>}
      {item.kind === "facility" && (
        <section className="service-links">
          <h5>Facilities served</h5>
          <p>
            This equipment is registered once. Service links show the apartments
            it supports.
          </p>
          {item.serviceLinks?.length ? (
            <ul>
              {item.serviceLinks.map((link: ServiceLink) => (
                <li key={link.id}>
                  <Building2 /> {link.targetName}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No service relationships yet.</p>
          )}
          <label>
            Facility location
            <select
              value={hierarchy?.id ?? ""}
              onChange={(event) => void onChooseLocation(event.target.value)}
            >
              <option value="">Choose location</option>
              {locations.map((location: Location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
            </select>
          </label>
          {hierarchy?.id === item.locationId && (
            <div className="service-targets">
              {hierarchy.units
                .filter((unit) => !linked.has(unit.id))
                .map((unit) => (
                  <button
                    className="button secondary-button"
                    key={unit.id}
                    onClick={() => void onLink(unit.id)}
                  >
                    <Plus size={15} /> {unit.name}
                  </button>
                ))}
            </div>
          )}
        </section>
      )}
      {item.status !== "active" && (
        <p className="archive-note">
          <Archive /> This record remains available for history and future
          references.
        </p>
      )}
    </div>
  );
}
