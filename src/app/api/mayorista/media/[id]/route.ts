import { catalogMedia } from "@/lib/wholesale-db";
import { catalogOwner, catalogFailure, serveCatalogMedia } from "@/lib/wholesale-http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const owner = await catalogOwner(request); if (owner instanceof Response) return owner;
    return serveCatalogMedia(request, await catalogMedia((await params).id, { owner }));
  } catch (e) { return catalogFailure(e); }
}
export const HEAD = GET;
