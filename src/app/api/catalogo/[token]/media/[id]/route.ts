import { catalogMedia } from "@/lib/wholesale-db";
import { serveCatalogMedia, catalogFailure } from "@/lib/wholesale-http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  try {
    const { id, token } = await params;
    return serveCatalogMedia(request, await catalogMedia(id, { token }));
  } catch (e) { return catalogFailure(e); }
}
export const HEAD = GET;
