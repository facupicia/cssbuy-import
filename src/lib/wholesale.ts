export const CATALOG_TOKEN = /^[a-f0-9]{48}$/;
export const CATALOG_UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const MAX_MODEL_MEDIA = 30;
export type CatalogMedia = { id: string; kind: "image" | "video"; url: string; poster?: string };
export type CatalogModel = { id: string; title: string; category: string; visible: boolean; media: CatalogMedia[] };
export type CatalogView = { title: string; intro: string; models: CatalogModel[] };
export type CatalogWorkspace = CatalogView & {
  token: string; enabled: boolean; revision: number;
  inventory: { id: string; title: string; photo: string | null; imported: boolean }[];
};
export class CatalogError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export function catalogText(value: unknown, max: number, required = false): string {
  if (typeof value !== "string" || value.length > max || (required && !value.trim())) {
    throw new CatalogError(required ? "Completá el nombre sin superar el límite de caracteres." : "Revisá el texto y su longitud.");
  }
  return value.trim();
}
export function catalogId(value: unknown): string {
  if (typeof value !== "string" || !CATALOG_UUID.test(value)) throw new CatalogError("El modelo o archivo no es válido.");
  return value;
}
export function catalogMediaUrl(base: string, id: string, thumb = false) {
  return `${base}/${id}${thumb ? "?thumb=1" : ""}`;
}
export function catalogRange(range: string | null, size: number) {
  if (!range) return { start: 0, end: size - 1, status: 200 };
  const m = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && start <= end && start < size
    ? { start, end, status: 206 } : null;
}
