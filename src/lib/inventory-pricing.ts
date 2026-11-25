export const PRICE_ROUNDING = [1, 100, 500, 1000] as const;
export type PriceFxSource = "blue" | "manual";
const MAX_ARS = 999_999_999;

export class InventoryPricingError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

function positive(value: unknown, name: string, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > max) {
    throw new InventoryPricingError(`Ingresá ${name} válido, mayor a cero.`);
  }
  return value;
}

export function priceFromUSD(usd: number, fx: number, rounding = 1): number {
  positive(usd, "un precio USD", 1_000_000);
  positive(fx, "un dólar en ARS", 10_000_000);
  if (!(PRICE_ROUNDING as readonly number[]).includes(rounding)) throw new InventoryPricingError("Elegí un redondeo válido.");
  const ars = Math.round(usd * fx / rounding) * rounding;
  if (ars <= 0 || ars > MAX_ARS) throw new InventoryPricingError("El precio calculado en pesos está fuera del rango permitido.");
  return ars;
}

/** Base elegida ahora; no representa el dólar histórico de compra o venta. */
export function usdFromARS(ars: number, fx: number): number {
  positive(ars, "un precio ARS", MAX_ARS);
  positive(fx, "un dólar en ARS", 10_000_000);
  return Math.round(ars / fx * 1_000_000) / 1_000_000;
}

export interface InventoryPricing {
  precioVentaUSD?: number | null;
  precioVentaFxARS?: number | null;
  precioVentaFxFuente?: PriceFxSource | null;
  precioVentaFxFecha?: string | null;
  precioVentaRedondeo?: number | null;
}

export function sanitizePricing(raw: Record<string, unknown>): InventoryPricing & { precioVentaARS?: number } {
  if (!("precioVentaUSD" in raw)) {
    if (["precioVentaFxARS", "precioVentaFxFuente", "precioVentaRedondeo"].some(key => key in raw)) throw new InventoryPricingError("Indicá también el precio base USD.");
    return {};
  }
  if (raw.precioVentaUSD === null) return { precioVentaUSD: null, precioVentaFxARS: null, precioVentaFxFuente: null, precioVentaFxFecha: null, precioVentaRedondeo: null };
  const usd = positive(raw.precioVentaUSD, "un precio USD", 1_000_000);
  const fx = positive(raw.precioVentaFxARS, "un dólar en ARS", 10_000_000);
  const fuente = raw.precioVentaFxFuente;
  if (fuente !== "blue" && fuente !== "manual") throw new InventoryPricingError("Elegí blue venta o una cotización manual.");
  const redondeo = raw.precioVentaRedondeo ?? 1;
  const ars = priceFromUSD(usd, fx, redondeo as number);
  return { precioVentaUSD: usd, precioVentaFxARS: fx, precioVentaFxFuente: fuente, precioVentaFxFecha: new Date().toISOString(), precioVentaRedondeo: redondeo as number, precioVentaARS: ars };
}

export interface RepriceInput {
  rows: { id: string; revision: string }[];
  fx: number;
  fuente: PriceFxSource;
  redondeo: number;
}

export function validateReprice(raw: Record<string, unknown>): RepriceInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new InventoryPricingError("Solicitud de precios inválida.");
  const fx = positive(raw.fx, "un dólar en ARS", 10_000_000);
  if (raw.fuente !== "blue" && raw.fuente !== "manual") throw new InventoryPricingError("Cotización inválida.");
  if (typeof raw.redondeo !== "number" || !(PRICE_ROUNDING as readonly number[]).includes(raw.redondeo)) throw new InventoryPricingError("Redondeo inválido.");
  if (!Array.isArray(raw.rows) || !raw.rows.length || raw.rows.length > 500) throw new InventoryPricingError("Seleccioná entre 1 y 500 productos.");
  const seen = new Set<string>();
  const rows = raw.rows.map(row => {
    if (!row || typeof row !== "object" || typeof row.id !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(row.id)
      || typeof row.revision !== "string" || !/^\d{1,20}$/.test(row.revision) || seen.has(row.id.toLowerCase())) throw new InventoryPricingError("Selección inválida o repetida. Actualizá el inventario.");
    seen.add(row.id.toLowerCase());
    return { id: row.id.toLowerCase(), revision: row.revision };
  });
  return { rows, fx, fuente: raw.fuente, redondeo: raw.redondeo };
}
