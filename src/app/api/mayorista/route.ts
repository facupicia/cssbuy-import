import { readStoreJson } from "@/lib/store-auth";
import { catalogWorkspace, mutateCatalog, catalogRateLimit } from "@/lib/wholesale-db";
import { catalogOwner, catalogJson, catalogFailure } from "@/lib/wholesale-http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const owner = await catalogOwner(request); if (owner instanceof Response) return owner;
    return catalogJson(await catalogWorkspace(owner));
  } catch (e) { return catalogFailure(e); }
}
export async function POST(request: Request) {
  try {
    const owner = await catalogOwner(request); if (owner instanceof Response) return owner;
    await catalogRateLimit(owner);
    let b: Record<string, unknown>;
    try { b = await readStoreJson(request, 750_000); if (!b || typeof b !== "object" || Array.isArray(b)) throw new Error(); }
    catch { return catalogJson({ error: "La solicitud no es válida o la foto supera el tamaño permitido." }, 400); }
    return catalogJson(await mutateCatalog(owner, b));
  } catch (e) { return catalogFailure(e); }
}
