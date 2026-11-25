import { FxRates } from "./types";

export interface LiveFx extends Partial<FxRates> {
  fetchedAt: string;
  error?: string;
}

// Dólar Argentina (blue/oficial/mep) desde dolarapi.com (gratis, sin API key, CORS habilitado)
const DOLARAPI_URL = "https://dolarapi.com/v1/dolares";
// CNY por USD desde open.er-api.com (gratis, sin API key, CORS habilitado)
const ER_API_URL = "https://open.er-api.com/v6/latest/USD";

/** Consulta acotada para precios: nunca sustituye blue por otra cotización. */
export async function fetchBlueSale(): Promise<{ venta: number; consultedAt: string }> {
  const response = await fetch(DOLARAPI_URL, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("No se pudo consultar el blue. Ingresá la cotización manualmente.");
  const data: unknown = await response.json();
  const blue = Array.isArray(data) ? data.find(row => row?.casa === "blue") : null;
  if (typeof blue?.venta !== "number" || !Number.isFinite(blue.venta) || blue.venta <= 0 || blue.venta > 10_000_000) throw new Error("No se recibió un valor blue venta válido. Ingresalo manualmente.");
  return { venta: blue.venta, consultedAt: new Date().toISOString() };
}

export async function fetchLiveFx(): Promise<LiveFx> {
  const result: LiveFx = { fetchedAt: new Date().toISOString() };
  const errors: string[] = [];

  try {
    const res = await fetch(DOLARAPI_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`dolarapi ${res.status}`);
    const arr = (await res.json()) as Array<{ casa?: string; nombre?: string; venta?: number; compra?: number }>;
    const byCasa: Record<string, { venta?: number; compra?: number }> = {};
    for (const d of arr) {
      const key = (d.casa || d.nombre || "").toLowerCase();
      if (key) byCasa[key] = d;
    }
    const pick = (...keys: string[]): number | undefined => {
      for (const k of keys) {
        const d = byCasa[k];
        if (d) {
          const v = Number(d.venta ?? d.compra);
          if (v > 0) return v;
        }
      }
      return undefined;
    };
    const blue = pick("blue");
    const oficial = pick("oficial");
    const mep = pick("bolsa", "mep", "contadoconliqui");
    if (blue) result.blue = blue;
    if (oficial) result.oficial = oficial;
    if (mep) result.mep = mep;
  } catch (e) {
    errors.push(`dolarapi: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    const res = await fetch(ER_API_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`er-api ${res.status}`);
    const data = (await res.json()) as { rates?: Record<string, number> };
    const cny = data?.rates?.CNY;
    if (cny && cny > 0) result.cny = Number(cny);
  } catch (e) {
    errors.push(`er-api: ${e instanceof Error ? e.message : String(e)}`);
  }

  if (errors.length && !result.blue && !result.cny) {
    result.error = errors.join("; ");
  }
  return result;
}
