import { promises as fs, createReadStream } from "node:fs";
import { Readable } from "node:stream";
import sharp from "sharp";
import { accountSessions } from "./auth";
import { isReportingOrigin } from "./integration-auth";
import { videoPath } from "./store-video-server";
import { CatalogError, catalogRange } from "./wholesale";

export const CATALOG_HEADERS = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow, noarchive" };
export const catalogJson = (body: unknown, status = 200) => Response.json(body, { status, headers: CATALOG_HEADERS });
export async function catalogOwner(request: Request): Promise<string | Response> {
  if (!["GET", "HEAD"].includes(request.method) && !isReportingOrigin(request)) return catalogJson({ error: "Origen no permitido." }, 403);
  const session = await accountSessions.read(request);
  return session?.user.role === "admin" ? session.user.id : catalogJson({ error: "Iniciá sesión para administrar tu catálogo." }, 401);
}
export function catalogFailure(e: unknown) {
  return e instanceof CatalogError ? catalogJson({ error: e.message }, e.status) : catalogJson({ error: "No se pudo completar la operación. Reintentá en unos instantes." }, 503);
}
export async function serveCatalogMedia(request: Request, media: { kind: "image" | "video"; source: string } | null | undefined) {
  if (!media) return new Response(null, { status: 404, headers: CATALOG_HEADERS });
  const thumb = new URL(request.url).searchParams.get("thumb") === "1";
  if (media.kind === "image") {
    // Provider URLs are browser redirects; arbitrary URLs are never fetched on the server.
    if (!media.source.startsWith("data:")) return new Response(null, { status: 302, headers: { ...CATALOG_HEADERS, Location: media.source } });
    try {
      const bytes = await sharp(Buffer.from(media.source.split(",")[1], "base64"), { limitInputPixels: 40_000_000 }).rotate()
        .resize({ width: thumb ? 480 : 1600, height: thumb ? 600 : 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: thumb ? 78 : 88 }).toBuffer();
      return new Response(request.method === "HEAD" ? null : new Uint8Array(bytes), { headers: { ...CATALOG_HEADERS, "Content-Type": "image/webp", "Content-Length": String(bytes.length) } });
    } catch { return new Response(null, { status: 404, headers: CATALOG_HEADERS }); }
  }
  try {
    const file = videoPath(media.source, thumb ? "jpg" : "mp4");
    const size = (await fs.stat(file)).size;
    const range = catalogRange(request.headers.get("range"), size);
    if (!range) return new Response(null, { status: 416, headers: { ...CATALOG_HEADERS, "Content-Range": `bytes */${size}` } });
    const headers = new Headers({ ...CATALOG_HEADERS, "Content-Type": thumb ? "image/jpeg" : "video/mp4", "Accept-Ranges": "bytes", "Content-Length": String(range.end - range.start + 1) });
    if (range.status === 206) headers.set("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
    return new Response(request.method === "HEAD" ? null : Readable.toWeb(createReadStream(file, { start: range.start, end: range.end })) as ReadableStream, { status: range.status, headers });
  } catch { return new Response(null, { status: 404, headers: CATALOG_HEADERS }); }
}
