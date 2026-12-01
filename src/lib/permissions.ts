export type Role = "admin" | "member" | "viewer";
export type Permission = "read" | "import" | "correct" | "manageKeys" | "manageWorkspace";

const MATRIX: Record<Role, Permission[]> = {
  admin: ["read", "import", "correct", "manageKeys", "manageWorkspace"],
  member: ["read", "import", "correct"],
  viewer: ["read"],
};

export const isRole = (r: unknown): r is Role => r === "admin" || r === "member" || r === "viewer";
export function can(role: string | undefined | null, permission: Permission): boolean {
  return isRole(role) && MATRIX[role].includes(permission);
}
