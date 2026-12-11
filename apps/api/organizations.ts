import { z } from "zod";

export const businessInput = z.strictObject({
  name: z.string().trim().min(2).max(120),
  businessType: z.string().trim().min(2).max(80),
  country: z.string().regex(/^[A-Z]{2}$/),
  currency: z.string().regex(/^[A-Z]{3}$/),
});

export const roles = [
  "owner",
  "admin",
  "manager",
  "cleaner",
  "maintenance",
  "security",
  "owner_viewer",
] as const;
export type Role = (typeof roles)[number];
export type BusinessInput = z.infer<typeof businessInput>;
export type Membership = BusinessInput & { id: string; role: Role };
export interface Organizations {
  list(userId: string): Promise<Membership[]>;
  find(userId: string, organizationId: string): Promise<Membership | null>;
  create(userId: string, input: BusinessInput): Promise<string>;
}

export async function authorizeOrganization(
  organizations: Organizations,
  userId: string,
  organizationId: string,
  allowedRoles: readonly Role[] = roles,
) {
  const membership = await organizations.find(userId, organizationId);
  return membership && allowedRoles.includes(membership.role)
    ? membership
    : null;
}
