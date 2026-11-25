import {
  InventoryItem,
  InventoryItemCalc,
  InventorySummary,
  InventoryEstado,
  InventoryTalle,
} from "./types";
import { canonizar } from "./variantes";
import { sanitizeStoreProfile } from "./store-product";
import { sanitizePricing } from "./inventory-pricing";

/**
 * Deriva los números de un ítem de inventario (stock, capital inmovilizado,
 * ganancia realizada y potencial). Función pura: sirve en cliente y servidor.
 */
export function calcInventoryItem(it: InventoryItem): InventoryItemCalc {
  let cantidadInicial = Math.max(0, Number(it.cantidadInicial) || 0);
  let cantidadVendida = Math.min(
    cantidadInicial,
    Math.max(0, Number(it.cantidadVendida) || 0)
  );

  let tallesCalc: InventoryItemCalc["tallesCalc"] = undefined;
  if (Array.isArray(it.talles) && it.talles.length > 0) {
    tallesCalc = it.talles.map((t) => {
      const cIni = Math.max(0, Number(t.cantidadInicial) || 0);
      const cVen = Math.min(cIni, Math.max(0, Number(t.cantidadVendida) || 0));
      return {
        talle: t.talle,
        cantidadInicial: cIni,
        cantidadVendida: cVen,
        sku: t.sku || null,
        stock: cIni - cVen,
      };
    });
    // Si tiene talles estructurados, la cantidad inicial y vendida del item
    // se derivan de la suma de sus talles para mantener coherencia total.
    cantidadInicial = tallesCalc.reduce((s, t) => s + t.cantidadInicial, 0);
    cantidadVendida = tallesCalc.reduce((s, t) => s + t.cantidadVendida, 0);
  }

  const stock = cantidadInicial - cantidadVendida;

  const costoUnitUSD = Number(it.costoUnitUSD) || 0;
  const costoUnitARS = Number(it.costoUnitARS) || 0;
  const precioVentaARS = Number(it.precioVentaARS) || 0;

  const gananciaUnitARS = precioVentaARS - costoUnitARS;

  return {
    ...it,
    cantidadInicial,
    cantidadVendida,
    costoUnitUSD,
    costoUnitARS,
    precioVentaARS,
    stock,
    tallesCalc,
    invertidoARS: costoUnitARS * cantidadInicial,
    capitalStockARS: costoUnitARS * stock,
    gananciaRealizadaARS: gananciaUnitARS * cantidadVendida,
    gananciaPotencialARS: gananciaUnitARS * stock,
    ingresoRealizadoARS: precioVentaARS * cantidadVendida,
    margenUnitPct: precioVentaARS > 0 ? gananciaUnitARS / precioVentaARS : 0,
  };
}

/** Estado sugerido a partir del stock, cuando el usuario no lo fija a mano. */
export function suggestEstado(
  cantidadInicial: number,
  cantidadVendida: number
): InventoryEstado {
  if (cantidadInicial > 0 && cantidadVendida >= cantidadInicial) return "agotado";
  return "en_deposito";
}

export function summarizeInventory(items: InventoryItem[]): InventorySummary {
  const calc = items.map(calcInventoryItem);
  const sum = (fn: (c: InventoryItemCalc) => number) =>
    calc.reduce((acc, c) => acc + fn(c), 0);

  return {
    totalItems: items.length,
    unidadesStock: sum((c) => c.stock),
    unidadesVendidas: sum((c) => c.cantidadVendida),
    capitalStockARS: sum((c) => c.capitalStockARS),
    invertidoTotalARS: sum((c) => c.invertidoARS),
    gananciaRealizadaARS: sum((c) => c.gananciaRealizadaARS),
    gananciaPotencialARS: sum((c) => c.gananciaPotencialARS),
    ingresoRealizadoARS: sum((c) => c.ingresoRealizadoARS),
  };
}

export const ESTADO_LABEL: Record<InventoryEstado, string> = {
  en_transito: "En tránsito",
  en_deposito: "En depósito",
  agotado: "Agotado",
};

export type InventoryInput = Partial<Omit<InventoryItem, "id" | "createdAt" | "updatedAt">>;

const ESTADOS: InventoryEstado[] = ["en_transito", "en_deposito", "agotado"];
const ORIGENES = ["manual", "cssbuy", "cotizacion"] as const;

/** Deja solo las claves conocidas del modelo y castea números/strings. */
export function sanitizeInventoryInput(body: Record<string, unknown>): InventoryInput {
  const num = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, n) : 0;
  };
  const str = (v: unknown) =>
    v === null || v === undefined || v === "" ? null : String(v);

  const out: InventoryInput = {};
  if ("nombre" in body) out.nombre = String(body.nombre ?? "").trim();
  if ("sku" in body) out.sku = str(body.sku);
  if ("variante" in body) out.variante = str(body.variante);
  if ("imagen" in body) out.imagen = str(body.imagen);
  if ("link" in body) out.link = str(body.link);
  if ("cantidadInicial" in body) out.cantidadInicial = num(body.cantidadInicial);
  if ("cantidadVendida" in body) out.cantidadVendida = num(body.cantidadVendida);
  if ("costoUnitUSD" in body) out.costoUnitUSD = num(body.costoUnitUSD);
  if ("costoUnitARS" in body) out.costoUnitARS = num(body.costoUnitARS);
  if ("precioVentaARS" in body) out.precioVentaARS = num(body.precioVentaARS);
  if ("estado" in body && ESTADOS.includes(body.estado as InventoryEstado)) {
    out.estado = body.estado as InventoryEstado;
  }
  if ("ubicacion" in body) out.ubicacion = str(body.ubicacion);
  if ("notas" in body) out.notas = str(body.notas);
  if ("origen" in body && ORIGENES.includes(body.origen as (typeof ORIGENES)[number])) {
    out.origen = body.origen as InventoryInput["origen"];
  }
  if ("origenRef" in body) out.origenRef = str(body.origenRef);
  if ("marcaId" in body) out.marcaId = str(body.marcaId);
  if ("tienda" in body) out.tienda = body.tienda === null ? null : sanitizeStoreProfile(body.tienda);

  if ("talles" in body) {
    // Talles canónicos y sin repetir ("2XL" y "XXL" son uno). Con talles, los
    // totales del ítem son su suma: así el listado y los reportes que leen
    // cantidad_inicial/vendida siguen sirviendo sin conocer los talles.
    const vistos = new Set<string>();
    const talles: InventoryTalle[] = [];
    for (const x of Array.isArray(body.talles) ? body.talles : []) {
      if (!x || typeof x !== "object") continue;
      const raw = x as Record<string, unknown>;
      const talle = canonizar(String(raw.talle ?? ""));
      if (!talle || vistos.has(talle)) continue;
      vistos.add(talle);
      const cantidadInicial = Math.round(num(raw.cantidadInicial));
      talles.push({
        talle,
        cantidadInicial,
        cantidadVendida: Math.min(cantidadInicial, Math.round(num(raw.cantidadVendida))),
        sku: str(raw.sku),
      });
    }
    out.talles = talles.length > 0 ? talles : null;
    if (out.talles) {
      out.cantidadInicial = talles.reduce((s, t) => s + t.cantidadInicial, 0);
      out.cantidadVendida = talles.reduce((s, t) => s + t.cantidadVendida, 0);
    }
  }

  return { ...out, ...sanitizePricing(body) };
}

/**
 * Operación de precio en lote. Se resuelve por ítem porque `markup` depende
 * del costo de cada fila.
 *   - porcentaje: sube o baja el precio actual un %  (ej. +10, -15)
 *   - markup:     precio = costo unitario * factor   (ej. 2.5)
 *   - fijo:       mismo precio para todos
 */
export type BulkPriceOp =
  | { modo: "porcentaje"; valor: number }
  | { modo: "markup"; valor: number }
  | { modo: "fijo"; valor: number };

export const BULK_PRICE_MODOS = ["porcentaje", "markup", "fijo"] as const;

export function isBulkPriceOp(v: unknown): v is BulkPriceOp {
  if (!v || typeof v !== "object") return false;
  const o = v as { modo?: unknown; valor?: unknown };
  return (
    typeof o.modo === "string" &&
    (BULK_PRICE_MODOS as readonly string[]).includes(o.modo) &&
    typeof o.valor === "number" &&
    Number.isFinite(o.valor)
  );
}

/** Umbral por defecto para avisar que a un ítem le queda poco stock. */
export const STOCK_BAJO_DEFAULT = 2;

/**
 * Operación de texto en lote sobre un campo.
 *
 *   fijar       -> el mismo valor para todos (mismo producto, distinto talle)
 *   reemplazar  -> buscar y reemplazar dentro del texto de cada uno
 *   prefijo     -> anteponer (agregar la marca adelante, por ejemplo)
 *   sufijo      -> agregar al final
 *
 * Se resuelve por fila porque salvo "fijar", el resultado depende del texto
 * que ya tenía cada ítem.
 */
export type CampoTexto = "nombre" | "notas";

export type BulkTextOp =
  | { campo: CampoTexto; modo: "fijar"; valor: string }
  | { campo: CampoTexto; modo: "reemplazar"; buscar: string; valor: string }
  | { campo: CampoTexto; modo: "prefijo"; valor: string }
  | { campo: CampoTexto; modo: "sufijo"; valor: string };

const CAMPOS_TEXTO: CampoTexto[] = ["nombre", "notas"];
const MODOS_TEXTO = ["fijar", "reemplazar", "prefijo", "sufijo"];

export function isBulkTextOp(v: unknown): v is BulkTextOp {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  if (typeof o.campo !== "string" || !CAMPOS_TEXTO.includes(o.campo as CampoTexto)) return false;
  if (typeof o.modo !== "string" || !MODOS_TEXTO.includes(o.modo)) return false;
  if (typeof o.valor !== "string") return false;
  if (o.modo === "reemplazar" && (typeof o.buscar !== "string" || o.buscar === "")) return false;
  // El nombre es obligatorio en la tabla: no se puede dejar vacío.
  if (o.campo === "nombre" && o.modo === "fijar" && !o.valor.trim()) return false;
  return true;
}

/** Aplica la operación en el cliente, para poder previsualizar el resultado. */
export function aplicarTextOp(actual: string | null | undefined, op: BulkTextOp): string {
  const base = actual ?? "";
  switch (op.modo) {
    case "fijar":
      return op.valor;
    case "reemplazar":
      return base.split(op.buscar).join(op.valor);
    case "prefijo":
      return op.valor + base;
    case "sufijo":
      return base + op.valor;
  }
}
