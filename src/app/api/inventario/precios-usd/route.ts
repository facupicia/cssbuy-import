import { NextResponse } from "next/server";
import { isPgConfigured, repriceInventoryUSD } from "@/lib/db";
import { InventoryPricingError, validateReprice } from "@/lib/inventory-pricing";
import { readStoreJson, storeGuard } from "@/lib/store-auth";
import { PRIVATE_HEADERS } from "@/lib/integration-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = await storeGuard(request); if (denied) return denied;
  if (!isPgConfigured()) return NextResponse.json({ error: "Inventario no configurado." }, { status: 503, headers: PRIVATE_HEADERS });
  try {
    let raw;
    try { raw = await readStoreJson(request, 100_000); }
    catch { return NextResponse.json({ error: "Solicitud inválida o demasiado grande." }, { status: 400, headers: PRIVATE_HEADERS }); }
    const ids = await repriceInventoryUSD(validateReprice(raw));
    return NextResponse.json({ count: ids.length }, { headers: PRIVATE_HEADERS });
  } catch (error) {
    if (error instanceof InventoryPricingError) return NextResponse.json({ error: error.message }, { status: error.status, headers: PRIVATE_HEADERS });
    console.error("Error actualizando precios USD:", error);
    return NextResponse.json({ error: "No se pudieron actualizar los precios. Reintentá." }, { status: 500, headers: PRIVATE_HEADERS });
  }
}
