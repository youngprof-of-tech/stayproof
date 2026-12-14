import { z } from "zod";

const id = z.string().uuid();

export const invitationCreateInput = z
  .strictObject({
    email: z.string().trim().email().max(254),
    role: z.enum(["cleaner", "maintenance", "owner_viewer"]),
    locationIds: z.array(id).max(100).default([]),
    unitIds: z.array(id).max(100).default([]),
  })
  .superRefine((value, context) => {
    if (value.role === "owner_viewer" && value.unitIds.length === 0)
      context.addIssue({
        code: "custom",
        path: ["unitIds"],
        message: "Select at least one apartment.",
      });
    if (value.role !== "owner_viewer" && value.locationIds.length === 0)
      context.addIssue({
        code: "custom",
        path: ["locationIds"],
        message: "Select at least one location.",
      });
  });

export const invitationTokenInput = z.strictObject({
  token: z.string().min(40).max(200),
});

export const staffAccessInput = z.strictObject({
  role: z.enum(["cleaner", "maintenance", "owner_viewer"]),
  locationIds: z.array(id).max(100).default([]),
  unitIds: z.array(id).max(100).default([]),
});
export const staffDeactivateInput = z.strictObject({
  role: z.enum(["cleaner", "maintenance", "owner_viewer"]),
});

export type InvitationCreateInput = z.infer<typeof invitationCreateInput>;
export type InvitationRole = InvitationCreateInput["role"];
export type StaffAccessInput = z.infer<typeof staffAccessInput>;

export type InvitationManagerAccess = {
  organizationId: string;
  userId: string;
  role: "owner" | "admin" | "manager";
  locationIds: string[] | null;
};
