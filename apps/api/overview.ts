export type OverviewRole = "owner" | "admin" | "manager";

export type OverviewAccess = {
  organizationId: string;
  userId: string;
  role: OverviewRole;
  locationIds: string[] | null;
};

export type OverviewFilter = { locationId?: string };

export type OverviewLocation = { id: string; name: string };

export type OverviewCounts = {
  activeApartments: number;
  inventoryRecords: number;
  cleaningAwaitingApproval: number;
  cleaningCorrections: number;
  preCheckinInspections: number;
  postCheckoutInspections: number;
  openDiscrepancies: number;
  maintenanceOpen: number;
  maintenanceAwaitingVerification: number;
};

export type OverviewAction = {
  id: string;
  kind:
    | "cleaning_review"
    | "cleaning_correction"
    | "pre_checkin"
    | "post_checkout"
    | "discrepancy"
    | "maintenance_open"
    | "maintenance_review";
  priority: number;
  title: string;
  detail: string;
  locationId: string;
  locationName: string;
  unitName: string;
  dueAt: string | null;
  target: "cleaning" | "stays" | "maintenance";
};

export type OperationalOverview = {
  generatedAt: string;
  filter: OverviewFilter;
  locations: OverviewLocation[];
  counts: OverviewCounts;
  actions: OverviewAction[];
};

export interface OperationalOverviewRepository {
  access(
    userId: string,
    organizationId: string,
  ): Promise<OverviewAccess | null>;
  load(
    access: OverviewAccess,
    filter: OverviewFilter,
  ): Promise<OperationalOverview | null>;
}
