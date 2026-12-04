import { publicCatalog } from "@/lib/wholesale-db";
import { catalogJson, catalogFailure } from "@/lib/wholesale-http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const catalog = await publicCatalog((await params).token);
    return catalog ? catalogJson(catalog) : catalogJson({ error: "Este catálogo no está disponible." }, 404);
  } catch (e) { return catalogFailure(e); }
}
