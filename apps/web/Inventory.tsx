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
  QrCode,
  Search,
  Wrench,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import QRCode from "qrcode";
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
  const [bulkSelection, setBulkSelection] = useState<Set<string>>(new Set());
  const [labelSize, setLabelSize] = useState(40);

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
  async function printBulkLabels() {
    const selectedItems = items.filter(
      (item) =>
        bulkSelection.has(item.id) &&
        item.status === "active" &&
        ["asset", "fixture", "facility"].includes(item.kind),
    );
    if (!selectedItems.length || selectedItems.length > 100) return;
    setBusy(true);
    setError("");
    try {
      const generated: { item: Item; payload: string; reference: string }[] =
        [];
      for (const item of selectedItems) {
        try {
          const value = await call<{
            printablePayload: string | null;
            shortReference: string;
          }>(organization.id, "qr/labels", {
            method: "POST",
            data: {
              inventoryId: item.id,
              idempotencyKey: crypto.randomUUID(),
            },
          });
          if (value.printablePayload)
            generated.push({
              item,
              payload: value.printablePayload,
              reference: value.shortReference,
            });
        } catch {
          // Existing labels cannot be reconstructed from their digest and are skipped.
        }
      }
      if (!generated.length)
        throw new Error(
          "Selected assets already have labels. Replace an individual label only when a new physical label is required.",
        );
      const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
      const pdf = await PDFDocument.create();
      const regular = await pdf.embedFont(StandardFonts.Helvetica);
      const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
      const pageWidth = 595.28;
      const pageHeight = 841.89;
      const margin = 28.35;
      const labelPoints = (labelSize / 25.4) * 72;
      const columns = Math.max(
        1,
        Math.floor((pageWidth - margin * 2) / labelPoints),
      );
      const rows = Math.max(
        1,
        Math.floor((pageHeight - margin * 2) / labelPoints),
      );
      const perPage = columns * rows;
      for (let index = 0; index < generated.length; index += 1) {
        if (index % perPage === 0) pdf.addPage([pageWidth, pageHeight]);
        const page = pdf.getPages().at(-1)!;
        const cell = index % perPage;
        const column = cell % columns;
        const row = Math.floor(cell / columns);
        const x = margin + column * labelPoints;
        const y = pageHeight - margin - (row + 1) * labelPoints;
        const entry = generated[index];
        const dataUrl = await QRCode.toDataURL(entry.payload, {
          errorCorrectionLevel: "M",
          margin: 4,
          width: 360,
          color: { dark: "#073c3a", light: "#ffffff" },
        });
        const image = await pdf.embedPng(dataUrl);
        const qrSize = labelPoints * 0.7;
        page.drawRectangle({
          x,
          y,
          width: labelPoints,
          height: labelPoints,
          borderWidth: 0.4,
          borderColor: rgb(0.75, 0.8, 0.78),
        });
        page.drawImage(image, {
          x: x + (labelPoints - qrSize) / 2,
          y: y + labelPoints * 0.25,
          width: qrSize,
          height: qrSize,
        });
        page.drawText("StayProof", {
          x: x + 4,
          y: y + labelPoints * 0.16,
          size: Math.max(6, labelPoints * 0.065),
          font: bold,
          color: rgb(0.03, 0.24, 0.23),
        });
        page.drawText(entry.reference, {
          x: x + 4,
          y: y + labelPoints * 0.08,
          size: Math.max(5, labelPoints * 0.05),
          font: regular,
          color: rgb(0.16, 0.25, 0.24),
        });
      }
      const bytes = await pdf.save();
      const blob = new Blob([new Uint8Array(bytes)], {
        type: "application/pdf",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `stayproof-qr-labels-${labelSize}mm.pdf`;
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice(
        `${generated.length} new labels prepared on an A4 sheet. Print at actual size; ${selectedItems.length - generated.length} existing labels were not silently rotated.`,
      );
      setBulkSelection(new Set());
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Labels could not be prepared.",
      );
    } finally {
      setBusy(false);
    }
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
          organizationId={organization.id}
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
          <div className="qr-bulk-toolbar">
            <strong>Print selected QR labels</strong>
            <span>{bulkSelection.size} selected · maximum 100</span>
            <label>
              Label size
              <select
                value={labelSize}
                onChange={(event) => setLabelSize(Number(event.target.value))}
              >
                <option value={30}>30 × 30 mm</option>
                <option value={40}>40 × 40 mm</option>
                <option value={50}>50 × 50 mm</option>
              </select>
            </label>
            <button
              className="button secondary-button"
              disabled={!bulkSelection.size || bulkSelection.size > 100 || busy}
              onClick={() => void printBulkLabels()}
            >
              Download A4 PDF
            </button>
            <small>
              Existing secure labels are skipped because their original token
              cannot be reconstructed from its digest.
            </small>
          </div>
          {filtered.length ? (
            <div className="inventory-list">
              {filtered.map((item) => {
                const definition = kinds.find(
                  (entry) => entry.value === item.kind,
                )!;
                const Icon = definition.icon;
                return (
                  <div className="inventory-select-row" key={item.id}>
                    <label className="inventory-select">
                      <input
                        type="checkbox"
                        aria-label={`Select ${item.name} for QR printing`}
                        disabled={
                          item.status !== "active" ||
                          !["asset", "fixture", "facility"].includes(item.kind)
                        }
                        checked={bulkSelection.has(item.id)}
                        onChange={(event) =>
                          setBulkSelection((current) => {
                            const next = new Set(current);
                            if (event.target.checked) next.add(item.id);
                            else next.delete(item.id);
                            return next;
                          })
                        }
                      />
                    </label>
                    <button onClick={() => void open(item.id)}>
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
                  </div>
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
  organizationId: string;
  item: Item;
  hierarchy: Hierarchy | null;
  locations: Location[];
  onEdit: () => void;
  onBack: () => void;
  onChooseLocation: (id: string) => Promise<void>;
  onLink: (id: string) => Promise<void>;
};

function InventoryDetail({
  organizationId,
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
      {["asset", "fixture", "facility"].includes(item.kind) &&
        item.status === "active" && (
          <QrIdentity organizationId={organizationId} item={item} />
        )}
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

type Label = {
  id: string;
  shortReference: string;
  status: string;
  createdAt: string;
  attachedAt?: string;
};
type Verification = {
  id: string;
  presence: string;
  serverReceivedAt: string;
  actorName: string;
  reviewStatus: string;
};
type VerificationRequirements = {
  serialComparisonRequired: boolean | number;
  photographRequired: boolean | number;
  functionalCheckRequired: boolean | number;
};

function QrIdentity({
  organizationId,
  item,
}: {
  organizationId: string;
  item: Item;
}) {
  const [labels, setLabels] = useState<Label[]>([]);
  const [verifications, setVerifications] = useState<Verification[]>([]);
  const [requirements, setRequirements] = useState<VerificationRequirements>({
    serialComparisonRequired: false,
    photographRequired: false,
    functionalCheckRequired: false,
  });
  const [scanInput, setScanInput] = useState("");
  const [captureMethod, setCaptureMethod] = useState<
    "camera_capture" | "manual_payload"
  >("manual_payload");
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerRef = useRef<{ stop: () => void } | null>(null);
  const [svg, setSvg] = useState("");
  const [identified, setIdentified] = useState<{
    labelId: string;
    inventoryId: string;
    name: string;
    labelStatus: string;
    identificationProof: string;
  } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    const value = await call<{
      labels: Label[];
      verifications: Verification[];
      requirements: VerificationRequirements;
    }>(organizationId, `qr/labels/${item.id}/history`);
    setLabels(value.labels);
    setVerifications(value.verifications);
    setRequirements(value.requirements);
  }
  useEffect(() => {
    void load().catch(() => undefined);
    return () => scannerRef.current?.stop();
  }, [organizationId, item.id]);
  async function generate() {
    setBusy(true);
    setMessage("");
    try {
      const value = await call<{ printablePayload: string | null }>(
        organizationId,
        "qr/labels",
        {
          method: "POST",
          data: { inventoryId: item.id, idempotencyKey: crypto.randomUUID() },
        },
      );
      if (!value.printablePayload)
        throw new Error(
          "The original printable token is not retained. Replace the label to print a new secure token.",
        );
      setScanInput(value.printablePayload);
      setSvg(
        await QRCode.toString(value.printablePayload, {
          type: "svg",
          errorCorrectionLevel: "M",
          margin: 4,
          width: 256,
          color: { dark: "#073c3a", light: "#ffffff" },
        }),
      );
      await load();
      setMessage(
        "Label generated. Download it now, then confirm only after attaching it to the asset.",
      );
    } catch (reason) {
      setMessage(
        reason instanceof Error
          ? reason.message
          : "Label could not be generated.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function lifecycle(label: Label, action: string) {
    const value = await call<{ printablePayload?: string }>(
      organizationId,
      `qr/labels/${label.id}/lifecycle`,
      { method: "POST", data: { action, idempotencyKey: crypto.randomUUID() } },
    );
    if (value.printablePayload) {
      setScanInput(value.printablePayload);
      setSvg(
        await QRCode.toString(value.printablePayload, {
          type: "svg",
          margin: 4,
          width: 256,
        }),
      );
    }
    await load();
    setMessage(
      action === "confirm_attachment"
        ? "Physical attachment recorded."
        : "Label history updated.",
    );
  }
  async function identify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      const value = await call<
        typeof identified & {
          labelId: string;
          inventoryId: string;
          name: string;
          labelStatus: string;
        }
      >(organizationId, "qr/lookup", {
        method: "POST",
        data: {
          payload: String(data.get("payload")),
          captureMethod,
          contextType: "inventory",
        },
      });
      setIdentified(value);
      setMessage(
        "Asset identified. A scan alone does not prove presence, authenticity or function.",
      );
    } catch {
      setIdentified(null);
      setMessage(
        "This code could not be resolved within your current access scope.",
      );
    }
  }
  async function startScanner() {
    setMessage("");
    setScanning(true);
    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      const reader = new BrowserQRCodeReader(undefined, {
        delayBetweenScanAttempts: 150,
      });
      scannerRef.current = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } }, audio: false },
        videoRef.current!,
        (result) => {
          if (!result) return;
          setScanInput(result.getText());
          setCaptureMethod("camera_capture");
          scannerRef.current?.stop();
          scannerRef.current = null;
          setScanning(false);
          setMessage(
            "Identifier captured locally. Select Identify asset to confirm authorization with StayProof.",
          );
        },
      );
    } catch {
      scannerRef.current?.stop();
      scannerRef.current = null;
      setScanning(false);
      setMessage(
        "Camera access is unavailable or was denied. Paste the QR payload or use the asset reference fallback.",
      );
    }
  }
  function stopScanner() {
    scannerRef.current?.stop();
    scannerRef.current = null;
    setScanning(false);
  }
  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!identified) return;
    const data = new FormData(event.currentTarget);
    await call(organizationId, "qr/verifications", {
      method: "POST",
      data: {
        labelId: identified.labelId,
        identificationProof: identified.identificationProof,
        inventoryId: identified.inventoryId,
        method: "qr_scan",
        contextType: "inventory",
        presence: String(data.get("presence")),
        labelIntegrity: String(data.get("labelIntegrity")),
        serialComparison: String(data.get("serialComparison")),
        conditionNote: String(data.get("conditionNote") || ""),
        idempotencyKey: crypto.randomUUID(),
      },
    });
    setIdentified(null);
    await load();
    setMessage(
      "Observation recorded with trusted server receipt time. Manager review may still be required.",
    );
  }
  async function saveRequirements(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await call(organizationId, `qr/labels/${item.id}/requirements`, {
      method: "POST",
      data: {
        serialComparisonRequired: data.has("serialComparisonRequired"),
        photographRequired: data.has("photographRequired"),
        functionalCheckRequired: data.has("functionalCheckRequired"),
      },
    });
    await load();
    setMessage("Verification requirements updated.");
  }
  async function review(id: string, action: string) {
    await call(organizationId, `qr/verifications/${id}/review`, {
      method: "POST",
      data: {
        action,
        note:
          action === "reviewed"
            ? "Manager reviewed this recorded observation."
            : "Manager requested a corrected verification observation.",
      },
    });
    await load();
    setMessage(
      "Manager review recorded without altering the original observation.",
    );
  }
  function download() {
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `stayproof-${labels[0]?.shortReference ?? "asset"}.svg`;
    anchor.click();
    URL.revokeObjectURL(url);
  }
  const current = labels.find((label) =>
    ["pending_attachment", "active", "damaged", "lost"].includes(label.status),
  );
  return (
    <section className="qr-identity" aria-labelledby="qr-identity-title">
      <div>
        <p className="eyebrow">Physical identification</p>
        <h5 id="qr-identity-title">
          <QrCode size={18} /> QR asset label
        </h5>
        <p>
          Opaque labels identify the registered record. Authorization and a
          submitted observation are still required.
        </p>
      </div>
      {message && (
        <p className="alert" role="status">
          {message}
        </p>
      )}
      <form className="qr-requirements" onSubmit={saveRequirements}>
        <h6>Stronger verification requirements</h6>
        <label>
          <input
            type="checkbox"
            name="serialComparisonRequired"
            defaultChecked={Boolean(requirements.serialComparisonRequired)}
            key={`serial-${Number(requirements.serialComparisonRequired)}`}
          />
          Compare serial number
        </label>
        <label>
          <input
            type="checkbox"
            name="photographRequired"
            defaultChecked={Boolean(requirements.photographRequired)}
            key={`photo-${Number(requirements.photographRequired)}`}
          />
          Require current condition photograph
        </label>
        <label>
          <input
            type="checkbox"
            name="functionalCheckRequired"
            defaultChecked={Boolean(requirements.functionalCheckRequired)}
            key={`function-${Number(requirements.functionalCheckRequired)}`}
          />
          Require functional check
        </label>
        <button className="button secondary-button">Save requirements</button>
      </form>
      {!current ? (
        <button
          className="button primary-button"
          disabled={busy}
          onClick={() => void generate()}
        >
          {busy ? "Generating…" : "Generate secure QR label"}
        </button>
      ) : (
        <div className="qr-current">
          <strong>{current.shortReference}</strong>
          <span>{current.status.replaceAll("_", " ")}</span>
          {current.status === "pending_attachment" && (
            <button
              className="button secondary-button"
              onClick={() => void lifecycle(current, "confirm_attachment")}
            >
              Confirm physical attachment
            </button>
          )}
          <button
            className="text-button"
            onClick={() => void lifecycle(current, "replace")}
          >
            Replace label
          </button>
          <button
            className="text-button"
            onClick={() => void lifecycle(current, "revoke")}
          >
            Revoke
          </button>
        </div>
      )}
      {svg && (
        <div className="qr-print-preview">
          <div dangerouslySetInnerHTML={{ __html: svg }} />
          <strong>{labels[0]?.shortReference}</strong>
          <small>
            Scan in StayProof to identify. Verification requires authorized
            sign-in.
          </small>
          <button className="button secondary-button" onClick={download}>
            Download printable SVG
          </button>
          <p className="muted">
            Print at actual size with the quiet white border intact. Test on the
            intended material before bulk use.
          </p>
        </div>
      )}
      <div className="qr-scanner">
        <video
          ref={videoRef}
          hidden={!scanning}
          muted
          playsInline
          aria-label="StayProof QR camera preview"
        />
        <button
          className="button secondary-button"
          type="button"
          onClick={() => (scanning ? stopScanner() : void startScanner())}
        >
          {scanning ? "Stop camera" : "Scan with camera"}
        </button>
        <small>
          Camera frames are decoded on this device and are not stored as
          evidence.
        </small>
      </div>
      <form className="qr-lookup" onSubmit={identify}>
        <label>
          Scan result or manual QR payload
          <input
            name="payload"
            value={scanInput}
            onChange={(event) => {
              setScanInput(event.target.value);
              setCaptureMethod("manual_payload");
            }}
            placeholder="SPQ1.…"
            required
          />
        </label>
        <button className="button secondary-button">Identify asset</button>
      </form>
      {identified && (
        <form className="qr-verification" onSubmit={verify}>
          <h6>{identified.name}</h6>
          <label>
            Presence
            <select name="presence">
              <option value="present">Present</option>
              <option value="present_damaged">
                Present with visible damage
              </option>
              <option value="present_faulty">
                Present but reported faulty
              </option>
              <option value="suspected_replacement">
                Suspected replacement
              </option>
              <option value="unable_to_verify">Unable to verify</option>
            </select>
          </label>
          <label>
            Label integrity
            <select name="labelIntegrity">
              <option value="intact">Intact</option>
              <option value="damaged">Damaged</option>
              <option value="suspected_replacement">
                Suspected replacement
              </option>
              <option value="not_observed">Not observed</option>
            </select>
          </label>
          <label>
            Serial comparison
            <select name="serialComparison">
              <option value="not_checked">Not checked</option>
              <option value="matched">Matched</option>
              <option value="mismatched">Mismatched</option>
              <option value="not_available">Not available</option>
            </select>
          </label>
          <label>
            Condition note
            <textarea name="conditionNote" maxLength={1000} />
          </label>
          <button className="button primary-button">Record observation</button>
        </form>
      )}
      <div className="qr-history">
        <h6>Verification history</h6>
        {verifications.length ? (
          verifications.map((entry) => (
            <article key={entry.id}>
              <strong>{entry.presence.replaceAll("_", " ")}</strong>
              <span>
                {entry.actorName} ·{" "}
                {new Date(entry.serverReceivedAt).toLocaleString()}
              </span>
              <small>{entry.reviewStatus.replaceAll("_", " ")}</small>
              {entry.reviewStatus !== "reviewed" && (
                <span className="qr-review-actions">
                  <button
                    className="text-button"
                    onClick={() => void review(entry.id, "reviewed")}
                  >
                    Mark reviewed
                  </button>
                  <button
                    className="text-button"
                    onClick={() => void review(entry.id, "correction_required")}
                  >
                    Request correction
                  </button>
                </span>
              )}
            </article>
          ))
        ) : (
          <p className="muted">
            No completed physical verification observations.
          </p>
        )}
      </div>
    </section>
  );
}
