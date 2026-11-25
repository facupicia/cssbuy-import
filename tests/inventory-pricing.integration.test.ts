import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { randomUUID } from "node:crypto";
import EmbeddedPostgres from "embedded-postgres";
import { sanitizeInventoryInput } from "../src/lib/inventory";

test("USD: migración aditiva, actualización atómica, revisión y ventas históricas", { timeout: 60_000 }, async t => {
  const before = { ...process.env };
  const server = createServer();
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  await new Promise<void>(resolve => server.close(() => resolve()));
  const database = new EmbeddedPostgres({ databaseDir: await mkdtemp(join(tmpdir(), "plug-usd-test-")), port, user: "postgres", password: "local-test-only", persistent: false,
    onLog: () => {}, onError: () => {}, initdbFlags: ["--encoding=UTF8", "--locale=C"], postgresFlags: ["-h", "127.0.0.1"] });
  let pool: import("pg").Pool | undefined;
  try {
    await database.initialise(); await database.start();
    Object.assign(process.env, { PGHOST: "127.0.0.1", PGPORT: String(port), PGUSER: "postgres", PGPASSWORD: "local-test-only", PGDATABASE: "postgres" });
    const db = await import("../src/lib/db"); pool = db.getPool();
    // Simulate the old schema before adding USD columns.
    await pool.query(`CREATE TABLE inventory_items (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), nombre TEXT NOT NULL,
      sku TEXT, variante TEXT, imagen TEXT, link TEXT, cantidad_inicial NUMERIC DEFAULT 0, cantidad_vendida NUMERIC DEFAULT 0,
      costo_unit_usd NUMERIC DEFAULT 0, costo_unit_ars NUMERIC DEFAULT 0, precio_venta_ars NUMERIC DEFAULT 0,
      estado TEXT DEFAULT 'en_deposito', ubicacion TEXT, notas TEXT, origen TEXT DEFAULT 'manual', origen_ref TEXT,
      created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now());
      INSERT INTO inventory_items(nombre, precio_venta_ars) VALUES ('Anterior ARS', 75000);`);
    const [legacy] = await db.getInventoryItems();
    assert.equal(legacy.precioVentaUSD, null);
    assert.equal(legacy.precioVentaARS, 75000);
    assert.match(legacy.revision!, /^\d+$/);
    const pricing = { precioVentaUSD: 50, precioVentaFxARS: 1500, precioVentaFxFuente: "manual", precioVentaRedondeo: 1 };
    const a = await db.insertInventoryItem(sanitizeInventoryInput({ ...pricing, nombre: "USD A", cantidadInicial: 3, costoUnitARS: 25000 }));
    const b = await db.insertInventoryItem(sanitizeInventoryInput({ ...pricing, nombre: "USD B", cantidadInicial: 1 }));
    const rows = [a, b].map(item => ({ id: item.id, revision: item.revision! }));
    const sales = await import("../src/lib/inventory-sales-db");
    await sales.recordInventorySale({ requestId: randomUUID(), itemId: a.id, fecha: "2025-09", unidades: 1, precioUnitARS: 70000 });
    await assert.rejects(db.repriceInventoryUSD({ rows, fx: 1600, fuente: "manual", redondeo: 100 }), /cambiaron/);
    assert.equal((await db.getInventoryItem(b.id))!.precioVentaARS, 75000, "el conflicto no aplica parte del lote");
    const current = await db.getInventoryItems();
    const result = await db.repriceInventoryUSD({ rows: current.filter(item => item.precioVentaUSD).map(item => ({ id: item.id, revision: item.revision! })), fx: 1600, fuente: "blue", redondeo: 100 });
    assert.equal(result.length, 2);
    assert.equal((await db.getInventoryItem(a.id))!.precioVentaARS, 80000);
    assert.equal((await db.getInventoryItem(a.id))!.precioVentaUSD, 50);
    await assert.rejects(db.updateInventoryItem(a.id, { notas: "Edición antigua", ...sanitizeInventoryInput(pricing) }, a.revision), /ficha cambió/);
    assert.equal((await db.getInventoryItem(a.id))!.cantidadVendida, 1);
    assert.equal((await sales.getInventorySalesReport("2025-09")).meses[0].facturadoARS, 70000);
    await db.bulkUpdateInventory([a.id, legacy.id], { ubicacion: "Depósito" }, { modo: "porcentaje", valor: 10 });
    assert.equal((await db.getInventoryItem(a.id))!.precioVentaARS, 80000);
    assert.equal((await db.getInventoryItem(legacy.id))!.precioVentaARS, 82500);
    await db.applyInventoryPrices([{ id: a.id, precioVentaARS: 999, costoUnitARS: 28000, costoUnitUSD: 20 }]);
    assert.equal((await db.getInventoryItem(a.id))!.precioVentaARS, 80000);
    assert.equal((await db.getInventoryItem(a.id))!.costoUnitARS, 28000);
    await assert.rejects(db.updateInventoryItem(a.id, { precioVentaARS: 90000 }), /base USD/);
    const fixed = await db.updateInventoryItem(a.id, { precioVentaUSD: null, precioVentaARS: 90000 });
    assert.equal(fixed!.precioVentaUSD, null);
    assert.equal(fixed!.precioVentaARS, 90000);
    await assert.rejects(db.repriceInventoryUSD({ rows: [{ id: b.id, revision: b.revision! }], fx: 1700, fuente: "blue", redondeo: 1 }), /cambiaron/);
    t.diagnostic("Migración, historial, conflicto y protección de precios USD verificados con PostgreSQL temporal.");
  } finally {
    if (pool) await pool.end();
    await database.stop(); process.env = before;
  }
});
