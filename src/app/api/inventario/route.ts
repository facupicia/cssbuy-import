import { deferInventoryMedia } from "@/lib/inventory-media";
import { storeGuard } from "@/lib/store-auth";
import { NextResponse } from "next/server";
import { isPgConfigured, getInventoryItems, insertInventoryItem } from "@/lib/db";
import { sanitizeInventoryInput, suggestEstado } from "@/lib/inventory";
import { readStoreJson } from "@/lib/store-auth";
import { PRIVATE_HEADERS } from "@/lib/integration-auth";
import { InventoryPricingError } from "@/lib/inventory-pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_DB = {
  error:
    "Postgres no configurado. Completá PGHOST/PGUSER/PGPASSWORD/PGDATABASE en .env.local para usar el inventario.",
};

export async function GET(request: Request) {
  const denied = await storeGuard(request); if (denied) return denied;
  if (!isPgConfigured()) {
    return NextResponse.json({ ...NO_DB, items: [] }, { status: 500 });
  }
  try {
    const items = await getInventoryItems({ media: "urls" });
    return NextResponse.json({ items }, { headers: PRIVATE_HEADERS });
  } catch (err) {
    console.error("Error leyendo inventario:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error de base de datos", items: [] },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const denied = await storeGuard(request); if (denied) return denied;
  if (!isPgConfigured()) {
    return NextResponse.json(NO_DB, { status: 500 });
  }
  try {
    let body;
    try { body = await readStoreJson(request, 7 * 1024 * 1024); }
    catch { return NextResponse.json({ error: "Solicitud inválida o demasiado grande (máximo 7 MB)" }, { status: 400 }); }

    // Alta múltiple (importación desde CSSBuy / cotizaciones)
    const list = Array.isArray(body) ? body : Array.isArray(body?.items) ? body.items : null;
    if (list) {
      const created = [];
      for (const raw of list) {
        const input = sanitizeInventoryInput(raw ?? {});
        if (!input.nombre) continue;
        input.cantidadInicial ??= 0;
        input.cantidadVendida ??= 0;
        input.estado ??= suggestEstado(input.cantidadInicial, input.cantidadVendida);
        input.origen ??= "manual";
        created.push(await insertInventoryItem(input));
      }
      return NextResponse.json({ items: created.map(item => deferInventoryMedia(item)), count: created.length }, { headers: PRIVATE_HEADERS });
    }

    const input = sanitizeInventoryInput(body ?? {});
    if (!input.nombre) {
      return NextResponse.json({ error: "El nombre es obligatorio" }, { status: 400 });
    }
    input.cantidadInicial ??= 0;
    input.cantidadVendida ??= 0;
    input.estado ??= suggestEstado(input.cantidadInicial, input.cantidadVendida);
    input.origen ??= "manual";

    const item = await insertInventoryItem(input);
    return NextResponse.json({ item: deferInventoryMedia(item) }, { headers: PRIVATE_HEADERS });
  } catch (err) {
    console.error("Error creando ítem de inventario:", err);
    if (err instanceof InventoryPricingError) return NextResponse.json({ error: err.message }, { status: err.status, headers: PRIVATE_HEADERS });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error" },
      { status: 500 }
    );
  }
}
