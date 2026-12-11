import { z } from "zod";

export const ownerViewerGrantInput = z.strictObject({
  email: z.string().trim().email().max(254),
  unitIds: z.array(z.string().uuid()).min(1).max(100),
});

export type OwnerViewerGrantInput = z.infer<typeof ownerViewerGrantInput>;

export type OwnerViewerAccess = {
  organizationId: string;
  userId: string;
  unitIds: string[];
};

export type OwnerViewerManagerAccess = {
  organizationId: string;
  userId: string;
  role: "owner" | "admin" | "manager";
  locationIds: string[] | null;
};
