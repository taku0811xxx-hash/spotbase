export const MAX_PRODUCTION_NAME = 100;
export function parseProductionName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const name = v.trim().replace(/\s+/g, " ");
  return name && name.length <= MAX_PRODUCTION_NAME ? name : null;
}
