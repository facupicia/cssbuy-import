import { InventoryItem, Cotizacion } from "./types";
import { gramsToKg } from "./inventory-weight";

/**
 * Trae a un ítem de inventario los números que ya decidiste en la cotización.
 *
 * El vínculo es el `oid` de CSSBuy: el inventario lo guarda en `origenRef` y
 * los productos de la cotización lo llevan en `oid`. No hace falta ninguna
 * tabla intermedia.
 *
 * Se sincroniza el precio Y el costo. El costo importa tanto como el precio:
 * la importación desde CSSBuy solo conoce lo que salió el producto, mientras
 * que la cotización prorratea el flete internacional, los impuestos y la
 * comisión del depósito. Copiar solo el precio dejaría márgenes inflados.
 */

export interface PriceDiff {
  /** En fichas USD solo se actualizan costos desde cotizaciones. */
  soloCostos?: boolean;
  id: string;
  nombre: string;
  oid: string;
  cotizacionId: string;
  cotizacionNombre: string;
  precioAntes: number;
  precioDespues: number;
  costoAntes: number;
  costoDespues: number;
  costoUSDDespues: number;
  /** true si algún número cambia de verdad. */
  cambia: boolean;
}

export interface SyncPlan {
  diffs: PriceDiff[];
  /** Ítems sin oid o sin producto equivalente en ninguna cotización. */
  sinMatch: { id: string; nombre: string; motivo: string }[];
}

export interface ProductoCotizado {
  /** "" si el producto se cargó a mano en la cotización. */
  oid: string;
  nombre: string;
  imagen: string | null;
  precioARS: number;
  costoARS: number;
  costoUSD: number;
  pesoKg: number;
  cotizacionId: string;
  cotizacionNombre: string;
  fecha: string;
}

/**
 * Todos los productos cotizados, de la cotización más nueva a la más vieja.
 * Si un oid aparece en varias cotizaciones queda solo el de la más reciente,
 * que es la decisión vigente. Los que no tienen ni precio ni costo no sirven
 * para nada y se saltean.
 */
export function productosCotizados(cotizaciones: Cotizacion[]): ProductoCotizado[] {
  const porFecha = [...cotizaciones].sort(
    (a, b) => new Date(b.fecha || 0).getTime() - new Date(a.fecha || 0).getTime()
  );

  const vistos = new Set<string>();
  const out: ProductoCotizado[] = [];

  for (const cot of porFecha) {
    const calcs = cot.resultados?.productosCalc ?? [];
    for (const pc of calcs) {
      const oid = (pc.oid || "").trim();
      if (oid && vistos.has(oid)) continue; // ya lo tomó una cotización más nueva

      // ventaUnitARS ya resuelve la precedencia precio manual > sugerido.
      const precioARS = Number(pc.ventaUnitARS) || 0;
      const costoARS = Number(pc.costoUnitARS) || 0;
      if (precioARS <= 0 && costoARS <= 0) continue;

      if (oid) vistos.add(oid);
      out.push({
        oid,
        nombre: pc.nombre || "Sin nombre",
        imagen: pc.imgURL || null,
        precioARS,
        costoARS,
        costoUSD: Number(pc.costoUnitUSD) || 0,
        pesoKg: gramsToKg(pc.pesoG),
        cotizacionId: cot.id,
        cotizacionNombre: cot.nombre || "Sin nombre",
        fecha: cot.fecha,
      });
    }
  }

  return out;
}

/** Índice oid -> producto cotizado vigente. */
export function indexarCotizaciones(cotizaciones: Cotizacion[]): Map<string, ProductoCotizado> {
  const idx = new Map<string, ProductoCotizado>();
  for (const p of productosCotizados(cotizaciones)) {
    if (p.oid) idx.set(p.oid, p);
  }
  return idx;
}

/** Redondeo a peso entero, igual que hace el resto de la app. */
const r = (n: number) => Math.round(n);

export function planificarSync(
  items: InventoryItem[],
  cotizaciones: Cotizacion[]
): SyncPlan {
  const idx = indexarCotizaciones(cotizaciones);
  const diffs: PriceDiff[] = [];
  const sinMatch: SyncPlan["sinMatch"] = [];

  for (const it of items) {
    const oid = (it.origenRef || "").trim();
    if (!oid) {
      sinMatch.push({ id: it.id, nombre: it.nombre, motivo: "sin oid de CSSBuy" });
      continue;
    }

    const cotizado = idx.get(oid);
    if (!cotizado) {
      sinMatch.push({ id: it.id, nombre: it.nombre, motivo: "no está en ninguna cotización" });
      continue;
    }

    const soloCostos = it.precioVentaUSD != null;
    const precioDespues = soloCostos ? r(it.precioVentaARS) : r(cotizado.precioARS);
    const costoDespues = r(cotizado.costoARS);
    const cambia =
      (precioDespues > 0 && precioDespues !== r(it.precioVentaARS)) ||
      (costoDespues > 0 && costoDespues !== r(it.costoUnitARS));

    diffs.push({
      soloCostos,
      id: it.id,
      nombre: it.nombre,
      oid,
      cotizacionId: cotizado.cotizacionId,
      cotizacionNombre: cotizado.cotizacionNombre,
      precioAntes: r(it.precioVentaARS),
      precioDespues,
      costoAntes: r(it.costoUnitARS),
      costoDespues,
      costoUSDDespues: cotizado.costoUSD,
      cambia,
    });
  }

  return { diffs, sinMatch };
}

/** Solo lo que efectivamente cambia, listo para mandar al endpoint. */
export function cambiosAAplicar(plan: SyncPlan) {
  return plan.diffs
    .filter((d) => d.cambia)
    .map((d) => ({
      id: d.id,
      precioVentaARS: d.precioDespues,
      costoUnitARS: d.costoDespues,
      costoUnitUSD: d.costoUSDDespues,
    }));
}
