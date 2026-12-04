import { readStoreJson } from "@/lib/store-auth";
import { catalogOwner, catalogFailure, catalogJson } from "@/lib/wholesale-http";
import { catalogRateLimit } from "@/lib/wholesale-db";
import { CatalogError, catalogId } from "@/lib/wholesale";
import { startUpload, loadUpload, putChunk, readChunk, completeUpload, cancelUpload, CHUNK_BYTES } from "@/lib/store-video-server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handle(request: Request) {
  try {
    const owner = await catalogOwner(request); if (owner instanceof Response) return owner;
    await catalogRateLimit(owner);
    const id = new URL(request.url).searchParams.get("id"), scope = `catalog:${owner}`;
    try {
      if (!id && request.method === "POST") return catalogJson(await startUpload(await readStoreJson(request, 2048), scope));
      const upload = await loadUpload(catalogId(id), scope);
      if (request.method === "PUT") await putChunk(upload, Number(new URL(request.url).searchParams.get("part")), await readChunk(request, CHUNK_BYTES));
      else if (request.method === "POST") await completeUpload(upload);
      else if (request.method === "DELETE") return catalogJson({ cancelled: await cancelUpload(upload) });
      return catalogJson({ id: upload.id, status: upload.status, error: upload.error });
    } catch (e) {
      if (e instanceof CatalogError) throw e;
      throw new CatalogError((e as NodeJS.ErrnoException).code ? "No se encontró la subida o no se pudo guardar el video." : (e as Error).message);
    }
  } catch (e) { return catalogFailure(e); }
}
export const POST = handle, PUT = handle, GET = handle, DELETE = handle;
