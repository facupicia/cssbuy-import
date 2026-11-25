import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import EmbeddedPostgres from "embedded-postgres";

// Real app and account with disposable PostgreSQL; orders, FX and quote saves are fixtures.
async function freePort() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
const port = await freePort(), pgPort = await freePort(), base = `http://localhost:${port}`;
const database = new EmbeddedPostgres({ databaseDir: await mkdtemp(join(tmpdir(), "plug-quote-identity-")), port: pgPort, user: "postgres", password: "local-test-only", persistent: false,
  onLog() {}, onError() {}, initdbFlags: ["--encoding=UTF8", "--locale=C"], postgresFlags: ["-h", "127.0.0.1"] });
let app, browser;
try {
  await database.initialise(); await database.start();
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { windowsHide: true, env: { ...process.env,
    PGHOST: "127.0.0.1", PGPORT: String(pgPort), PGUSER: "postgres", PGPASSWORD: "local-test-only", PGDATABASE: "postgres", ADMIN_PASSWORD: "isolated-test-bootstrap-key",
    BUSINESS_APP_ORIGIN: base, BETTER_AUTH_SECRET: "isolated-test-only-secret-32-characters", TIENDANUBE_ACCESS_TOKEN: "", META_ACCESS_TOKEN: "" }, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  app.stdout.on("data", chunk => { output += chunk; }); app.stderr.on("data", chunk => { output += chunk; });
  for (let i = 0; i < 80; i++) {
    if (app.exitCode !== null) throw new Error(output);
    try { if ((await fetch(`${base}/ingresar`)).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  const signup = await fetch(`${base}/api/admin/bootstrap`, { method: "POST", headers: { origin: base, "content-type": "application/json" }, body: JSON.stringify({ name: "Fixture", email: "fixture@example.com", password: "isolated-test-personal-password", adminPassword: "isolated-test-bootstrap-key", rememberMe: true }) });
  assert.equal(signup.status, 200, await signup.text());
  const cookies = signup.headers.getSetCookie().map(value => value.split(";")[0]).filter(value => !value.endsWith("="));
  browser = await chromium.launch({ headless: true });
  await mkdir(".impeccable/review", { recursive: true });
  const common = { producto: "Remera del mismo modelo", imagen: "", url: "https://example.com/product/one", vendedor: "Fixture", envio_local_cny: 5, envio_china_cny: 0, estado: "En almacén", tracking: "", fecha_pedido: 1750000000 };
  const orders = [
    { ...common, oid: "fixture-M", variante: "Negra / M", precio_unitario_cny: 100, cantidad: 1, peso_g: 200 },
    { ...common, oid: "fixture-L", variante: "Negra / L", precio_unitario_cny: 120, cantidad: 2, peso_g: 350 },
  ];
  for (const width of [1365, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 } });
    await context.addCookies(cookies.map(value => { const index = value.indexOf("="); return { name: value.slice(0, index), value: value.slice(index + 1), url: base }; }));
    const page = await context.newPage(); page.setDefaultTimeout(10000);
    const errors = []; let saved = null;
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(data => localStorage.setItem("cssbuy-orders", JSON.stringify(data)), orders);
    await page.route("**/api/cssbuy/**", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, orders, records: [] }) }));
    await page.route("https://dolarapi.com/**", route => route.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify([{ casa: "blue", venta: 1500 }]) }));
    await page.route("https://open.er-api.com/**", route => route.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ rates: { CNY: 7 } }) }));
    await page.route("**/api/cotizaciones", route => {
      assert.equal(route.request().method(), "POST"); saved = route.request().postDataJSON();
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ cotizacion: { ...saved, id: "fixture-quote", fecha: "2026-11-24" } }) });
    });
    await page.goto(`${base}/`);
    const card = oid => page.locator(".max-h-72 > div").filter({ has: page.getByText(`#${oid}`, { exact: true }) });
    await card("fixture-M").getByRole("button", { name: "Agregar", exact: true }).click();
    assert.equal(await card("fixture-L").getByRole("button", { name: "Agregado", exact: true }).count(), 0, "un pedido distinto no debe marcarse agregado por compartir enlace");
    await card("fixture-L").getByRole("button", { name: "Agregar", exact: true }).click();
    const names = page.getByPlaceholder("Nombre del producto").filter({ visible: true });
    assert.equal(await names.count(), 2, "cada pedido conserva su propia fila");
    assert.equal(await card("fixture-M").getByRole("button", { name: "Agregado", exact: true }).isDisabled(), true);
    assert.equal(await card("fixture-L").getByRole("button", { name: "Agregado", exact: true }).isDisabled(), true);
    await page.getByRole("button", { name: "Quitar del paquete", exact: true }).filter({ visible: true }).first().click();
    assert.equal(await names.count(), 1);
    assert.equal(await card("fixture-M").getByRole("button", { name: "Agregar", exact: true }).isEnabled(), true);
    assert.equal(await card("fixture-L").getByRole("button", { name: "Agregado", exact: true }).isDisabled(), true);
    await page.getByRole("button", { name: "Importar visibles (2)", exact: true }).click();
    assert.equal(await names.count(), 2, "el lote incorpora el pedido que falta aunque comparta URL");
    await page.getByRole("button", { name: "Importar visibles (2)", exact: true }).click();
    assert.equal(await names.count(), 2, "el mismo número de pedido no se duplica");
    await names.first().fill("Variante L editada");
    assert.equal(await names.nth(1).inputValue(), common.producto, "editar una fila no cambia la otra");
    await page.getByRole("button", { name: "Guardar cotización", exact: true }).click();
    await page.waitForFunction(() => localStorage.getItem("cssbuy-cotizaciones-local"));
    assert.equal(saved.productos.length, 2);
    assert.equal(new Set(saved.productos.map(product => product.id)).size, 2);
    assert.equal(saved.productos.find(product => product.oid === "fixture-M").cantidad, 1);
    assert.equal(saved.productos.find(product => product.oid === "fixture-M").pesoG, 200);
    assert.equal(saved.productos.find(product => product.oid === "fixture-L").cantidad, 2);
    assert.equal(saved.productos.find(product => product.oid === "fixture-L").precioCNY, 120);
    assert.equal(saved.productos.find(product => product.oid === "fixture-L").nombre, "Variante L editada");
    await page.screenshot({ path: `.impeccable/review/calculator-order-identity-${width}.png`, fullPage: true });
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`${width}px: URL compartida con pedidos distintos, importación individual/lote, deduplicación por pedido, edición y guardado separados OK`);
  }
} finally {
  if (browser) await browser.close();
  if (app && app.exitCode === null) { const ended = new Promise(resolve => app.once("exit", resolve)); app.kill(); await ended; }
  await database.stop();
}
