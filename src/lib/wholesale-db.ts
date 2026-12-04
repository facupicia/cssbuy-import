import { randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { getPool, getInventoryItem, getInventoryItems } from "./db";
import { storePhotos, validPhoto } from "./store-product";
import { resolveInventoryPhotoSource } from "./inventory-media";
import { loadUpload } from "./store-video-server";
import { CATALOG_TOKEN, CATALOG_UUID, MAX_MODEL_MEDIA, CatalogError, catalogId, catalogText, catalogMediaUrl, type CatalogModel, type CatalogView, type CatalogWorkspace } from "./wholesale";

let schema: Promise<void> | undefined;
export function ensureCatalogSchema() {
  return schema ??= (async () => {
    const db = await getPool().connect();
    try {
      await db.query("SELECT pg_advisory_lock(73428009)");
      await db.query(`CREATE TABLE IF NOT EXISTS plug_catalogs (
        id UUID PRIMARY KEY, owner_id TEXT NOT NULL UNIQUE, token TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL DEFAULT 'Catálogo mayorista', intro TEXT NOT NULL DEFAULT '',
        enabled BOOLEAN NOT NULL DEFAULT false, revision INTEGER NOT NULL DEFAULT 1
      ); CREATE TABLE IF NOT EXISTS plug_catalog_models (
        id UUID PRIMARY KEY, catalog_id UUID NOT NULL REFERENCES plug_catalogs(id) ON DELETE CASCADE,
        title TEXT NOT NULL, category TEXT NOT NULL DEFAULT '', visible BOOLEAN NOT NULL DEFAULT false,
        inventory_id UUID, position BIGSERIAL, UNIQUE(catalog_id,inventory_id)
      ); CREATE TABLE IF NOT EXISTS plug_catalog_media (
        id UUID PRIMARY KEY, model_id UUID NOT NULL REFERENCES plug_catalog_models(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK (kind IN ('image','video')), source TEXT NOT NULL, position BIGSERIAL
      ); CREATE INDEX IF NOT EXISTS plug_catalog_models_catalog ON plug_catalog_models(catalog_id);
      CREATE INDEX IF NOT EXISTS plug_catalog_media_model ON plug_catalog_media(model_id);
      CREATE TABLE IF NOT EXISTS plug_catalog_limits (owner_id TEXT PRIMARY KEY, started_at TIMESTAMPTZ NOT NULL, calls INTEGER NOT NULL)`);
    } finally {
      try { await db.query("SELECT pg_advisory_unlock(73428009)"); } finally { db.release(); }
    }
  })().catch(e => { schema = undefined; throw e; });
}
type CatalogRow = { id: string; token: string; title: string; intro: string; enabled: boolean; revision: number };
async function ownerCatalog(owner: string): Promise<CatalogRow> {
  await ensureCatalogSchema();
  await getPool().query(`INSERT INTO plug_catalogs(id,owner_id,token) VALUES($1,$2,$3) ON CONFLICT(owner_id) DO NOTHING`, [randomUUID(), owner, randomBytes(24).toString("hex")]);
  return (await getPool().query<CatalogRow>("SELECT id,token,title,intro,enabled,revision FROM plug_catalogs WHERE owner_id=$1", [owner])).rows[0];
}
async function models(catalogId: string, base: string, publicOnly: boolean): Promise<CatalogModel[]> {
  // Metadata only: neither original media nor inventory/business columns enter this projection.
  const r = await getPool().query(`SELECT m.id,m.title,m.category,m.visible,
    COALESCE(json_agg(json_build_object('id',p.id,'kind',p.kind) ORDER BY p.position) FILTER (WHERE p.id IS NOT NULL),'[]') AS media
    FROM plug_catalog_models m LEFT JOIN plug_catalog_media p ON p.model_id=m.id
    WHERE m.catalog_id=$1 AND ($2::boolean=false OR (m.visible AND EXISTS(SELECT 1 FROM plug_catalog_media WHERE model_id=m.id)))
    GROUP BY m.id ORDER BY m.position`, [catalogId, publicOnly]);
  return r.rows.map(row => ({ ...row, media: row.media.map((p: { id: string; kind: "image" | "video" }) => ({ ...p, url: catalogMediaUrl(base, p.id), ...(p.kind === "video" ? { poster: catalogMediaUrl(base, p.id, true) } : {}) })) }));
}
export async function catalogWorkspace(owner: string): Promise<CatalogWorkspace> {
  const catalog = await ownerCatalog(owner);
  const [list, inventory, imported] = await Promise.all([
    models(catalog.id, "/api/mayorista/media", false), getInventoryItems({ media: "urls" }),
    getPool().query("SELECT inventory_id FROM plug_catalog_models WHERE catalog_id=$1 AND inventory_id IS NOT NULL", [catalog.id]),
  ]);
  const ids = new Set(imported.rows.map(r => r.inventory_id));
  return { title: catalog.title, intro: catalog.intro, token: catalog.token, enabled: catalog.enabled, revision: catalog.revision, models: list,
    inventory: inventory.filter(i => i.imagen).map(i => ({ id: i.id, title: i.nombre, photo: i.imagen ?? null, imported: ids.has(i.id) })) };
}
export async function publicCatalog(token: string): Promise<CatalogView | null> {
  if (!CATALOG_TOKEN.test(token)) return null;
  await ensureCatalogSchema();
  const row = (await getPool().query<CatalogRow>("SELECT id,title,intro FROM plug_catalogs WHERE token=$1 AND enabled", [token])).rows[0];
  if (!row) return null;
  return { title: row.title, intro: row.intro, models: await models(row.id, `/api/catalogo/${token}/media`, true) };
}
export async function catalogRateLimit(owner: string) {
  await ensureCatalogSchema();
  const r = await getPool().query(`INSERT INTO plug_catalog_limits VALUES($1,now(),1) ON CONFLICT(owner_id) DO UPDATE SET
    calls=CASE WHEN plug_catalog_limits.started_at<now()-interval '1 minute' THEN 1 ELSE plug_catalog_limits.calls+1 END,
    started_at=CASE WHEN plug_catalog_limits.started_at<now()-interval '1 minute' THEN now() ELSE plug_catalog_limits.started_at END RETURNING calls`, [owner]);
  if (r.rows[0].calls > 360) throw new CatalogError("Esperá un minuto antes de continuar.", 429);
}
async function modelForUpdate(db: PoolClient, catalog: string, id: unknown) {
  const row = (await db.query("SELECT id FROM plug_catalog_models WHERE catalog_id=$1 AND id=$2 FOR UPDATE", [catalog, catalogId(id)])).rows[0];
  if (!row) throw new CatalogError("El modelo ya no está en tu catálogo.", 404);
  return row.id as string;
}
export async function mutateCatalog(owner: string, b: Record<string, unknown>) {
  await ownerCatalog(owner);
  if (!Number.isSafeInteger(b.revision) || Number(b.revision) < 1) throw new CatalogError("Actualizá el catálogo antes de guardar.");
  const db = await getPool().connect();
  try {
    await db.query("BEGIN");
    const catalog = (await db.query<CatalogRow>("SELECT id,revision FROM plug_catalogs WHERE owner_id=$1 FOR UPDATE", [owner])).rows[0];
    if (catalog.revision !== b.revision) throw new CatalogError("El catálogo cambió en otra pestaña. Actualizalo antes de continuar.", 409);
    if (b.action === "settings") {
      if (typeof b.enabled !== "boolean") throw new CatalogError("Elegí si el link está activo.");
      if (b.enabled && !(await db.query(`SELECT 1 FROM plug_catalog_models m JOIN plug_catalog_media p ON p.model_id=m.id WHERE m.catalog_id=$1 AND m.visible LIMIT 1`, [catalog.id])).rowCount) throw new CatalogError("Mostrá al menos un modelo con fotos o videos antes de activar el link.");
      await db.query("UPDATE plug_catalogs SET title=$2,intro=$3,enabled=$4 WHERE id=$1", [catalog.id, catalogText(b.title, 100, true), catalogText(b.intro, 500), b.enabled]);
    } else if (b.action === "create") {
      if (Number((await db.query("SELECT count(*) FROM plug_catalog_models WHERE catalog_id=$1", [catalog.id])).rows[0].count) >= 500) throw new CatalogError("El catálogo admite hasta 500 modelos.");
      await db.query("INSERT INTO plug_catalog_models(id,catalog_id,title,category) VALUES($1,$2,$3,$4)", [randomUUID(), catalog.id, catalogText(b.title, 120, true), catalogText(b.category ?? "", 60)]);
    } else if (b.action === "import") {
      if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 30) throw new CatalogError("Elegí entre 1 y 30 productos por vez.");
      const ids = [...new Set(b.ids.map(catalogId))];
      const count = Number((await db.query("SELECT count(*) FROM plug_catalog_models WHERE catalog_id=$1", [catalog.id])).rows[0].count);
      if (count + ids.length > 500) throw new CatalogError("El catálogo admite hasta 500 modelos.");
      for (const id of ids) {
        const item = await getInventoryItem(id);
        if (!item) throw new CatalogError("Uno de los productos ya no existe. Actualizá la lista.", 409);
        const sources = storePhotos(item).map(resolveInventoryPhotoSource).filter((v): v is string => !!v && validPhoto(v));
        if (!sources.length) throw new CatalogError(`Agregá fotos válidas a ${item.nombre} antes de importarlo.`);
        const modelId = randomUUID();
        const inserted = await db.query("INSERT INTO plug_catalog_models(id,catalog_id,title,category,inventory_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT(catalog_id,inventory_id) DO NOTHING RETURNING id", [modelId, catalog.id, item.nombre.slice(0, 120), (item.tienda?.categoria ?? "").slice(0, 60), id]);
        if (inserted.rowCount) for (const source of sources.slice(0, MAX_MODEL_MEDIA)) await db.query("INSERT INTO plug_catalog_media(id,model_id,kind,source) VALUES($1,$2,'image',$3)", [randomUUID(), modelId, source]);
      }
    } else {
      const id = await modelForUpdate(db, catalog.id, b.modelId);
      if (b.action === "model") {
        if (typeof b.visible !== "boolean") throw new CatalogError("Elegí la visibilidad del modelo.");
        if (b.visible && !(await db.query("SELECT 1 FROM plug_catalog_media WHERE model_id=$1 LIMIT 1", [id])).rowCount) throw new CatalogError("Subí al menos una foto o video para mostrar el modelo.");
        await db.query("UPDATE plug_catalog_models SET title=$2,category=$3,visible=$4 WHERE id=$1", [id, catalogText(b.title, 120, true), catalogText(b.category, 60), b.visible]);
      } else if (b.action === "deleteModel") {
        await db.query("DELETE FROM plug_catalog_models WHERE id=$1", [id]);
      } else if (b.action === "addMedia") {
        if (Number((await db.query("SELECT count(*) FROM plug_catalog_media WHERE model_id=$1", [id])).rows[0].count) >= MAX_MODEL_MEDIA) throw new CatalogError(`Cada modelo admite hasta ${MAX_MODEL_MEDIA} fotos y videos.`);
        let source: string, kind: "image" | "video";
        if (b.uploadId) {
          source = catalogId(b.uploadId); kind = "video";
          const upload = await loadUpload(source, `catalog:${owner}`);
          if (upload.status !== "ready") throw new CatalogError("El video todavía no está listo.");
        } else {
          if (typeof b.photo !== "string" || !b.photo.startsWith("data:image/") || !validPhoto(b.photo)) throw new CatalogError("Subí una foto JPG, PNG o WebP válida.");
          // Decode and validate server-side, never serve user-controlled SVG/HTML.
          const sharp = (await import("sharp")).default;
          try {
            const bytes = Buffer.from(b.photo.split(",")[1], "base64");
            const output = await sharp(bytes, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 86 }).toBuffer();
            source = `data:image/webp;base64,${output.toString("base64")}`;
          } catch { throw new CatalogError("No pudimos abrir la foto. Probá con otro archivo."); }
          kind = "image";
        }
        await db.query("INSERT INTO plug_catalog_media(id,model_id,kind,source) VALUES($1,$2,$3,$4)", [randomUUID(), id, kind, source]);
      } else if (b.action === "deleteMedia") {
        const deleted = await db.query("DELETE FROM plug_catalog_media WHERE model_id=$1 AND id=$2 RETURNING id", [id, catalogId(b.mediaId)]);
        if (!deleted.rowCount) throw new CatalogError("El archivo ya no existe.", 404);
        await db.query("UPDATE plug_catalog_models SET visible=false WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM plug_catalog_media WHERE model_id=$1)", [id]);
      } else if (b.action === "cover") {
        const changed = await db.query("UPDATE plug_catalog_media SET position=(SELECT COALESCE(min(position),0)-1 FROM plug_catalog_media WHERE model_id=$1) WHERE model_id=$1 AND id=$2 RETURNING id", [id, catalogId(b.mediaId)]);
        if (!changed.rowCount) throw new CatalogError("El archivo ya no existe.", 404);
      } else throw new CatalogError("La acción no es válida.");
    }
    await db.query("UPDATE plug_catalogs SET revision=revision+1 WHERE id=$1", [catalog.id]);
    await db.query("COMMIT");
  } catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }
  return catalogWorkspace(owner);
}
export async function catalogMedia(id: string, access: { owner: string } | { token: string }) {
  if (!CATALOG_UUID.test(id) || ("token" in access && !CATALOG_TOKEN.test(access.token))) return null;
  await ensureCatalogSchema();
  const r = await getPool().query(`SELECT p.kind,p.source FROM plug_catalog_media p
    JOIN plug_catalog_models m ON m.id=p.model_id JOIN plug_catalogs c ON c.id=m.catalog_id
    WHERE p.id=$1 AND ${"owner" in access ? "c.owner_id=$2" : "c.token=$2 AND c.enabled AND m.visible"}`, [id, "owner" in access ? access.owner : access.token]);
  return r.rows[0] as { kind: "image" | "video"; source: string } | undefined;
}
