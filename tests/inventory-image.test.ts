import { test } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import sharp from "sharp";
import { mockAccount } from "./helpers/account";
import { GET } from "../src/app/api/inventario/[id]/photos/[index]/route";
import { inventoryImage } from "../src/lib/inventory-image";

const id = "12345678-1234-1234-1234-123456789abc";
const version = "2026-11-24T12:00:00.000Z";

test("fotos heredadas: convierte HTTP y URL sin protocolo a HTTPS sin descargar del servidor", async t => {
  const cookie = mockAccount(t);
  let source = "http://example.com/photo.jpg";
  t.mock.method(Pool.prototype, "query", async (sql: string) => ({ rows: sql.includes(" AS source") ? [{ source, updated_at: new Date(version) }] : [] }));
  t.mock.method(globalThis, "fetch", async () => { throw new Error("La ruta no debe descargar URLs remotas"); });
  const request = () => GET(new Request(`https://panel.example/api/inventario/${id}/photos/0?v=${version}`, { headers: { cookie } }), { params: Promise.resolve({ id, index: "0" }) });
  for (const value of ["http://example.com/photo.jpg", "//example.com/photo.jpg", "https://example.com/photo.jpg"]) {
    source = value;
    const response = await request();
    assert.equal(response.status, 302, value);
    assert.equal(response.headers.get("location"), "https://example.com/photo.jpg");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.match(response.headers.get("cache-control")!, /private/);
    assert.equal(response.headers.get("vary"), "Cookie");
  }
  for (const value of ["javascript:alert(1)", "ftp://example.com/a.jpg", "https://user:pass@example.com/a.jpg", "//user:pass@example.com/a.jpg", "/relative.jpg", "https://example.com/" + "x".repeat(2048)]) {
    source = value;
    assert.equal((await request()).status, 404, value);
  }
  assert.equal((await GET(new Request(`https://panel.example/api/inventario/${id}/photos/0`), { params: Promise.resolve({ id, index: "0" }) })).status, 401);
});

test("miniaturas: conserva el original si falla el procesador", async t => {
  const original = await sharp({ create: { width: 32, height: 32, channels: 3, background: "white" } }).png().toBuffer();
  const source = "data:image/png;base64," + original.toString("base64");
  t.mock.method(sharp.prototype, "toBuffer", async () => { throw new Error("Fallo temporal del procesador"); });
  const image = await inventoryImage(source, true);
  assert.equal(image!.type, "image/png");
  assert.deepEqual(image!.bytes, original);
});

test("miniaturas: reduce una imagen válida y mantiene el original", async () => {
  const original = await sharp({ create: { width: 320, height: 180, channels: 3, background: "white" } }).jpeg().toBuffer();
  const source = "data:image/jpeg;base64," + original.toString("base64");
  const image = await inventoryImage(source, true);
  assert.equal(image!.type, "image/webp");
  assert.equal((await sharp(image!.bytes).metadata()).width, 256);
  assert.deepEqual((await inventoryImage(source, false))!.bytes, original);
});
