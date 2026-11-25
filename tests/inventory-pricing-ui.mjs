import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import EmbeddedPostgres from "embedded-postgres";

// Real app, account and HTTP; disposable database, synthetic data, mocked FX.
async function freePort() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
const port = await freePort(), pgPort = await freePort(), base = `http://localhost:${port}`;
const database = new EmbeddedPostgres({ databaseDir: await mkdtemp(join(tmpdir(), "plug-usd-ui-")), port: pgPort, user: "postgres", password: "local-test-only", persistent: false,
  onLog() {}, onError() {}, initdbFlags: ["--encoding=UTF8", "--locale=C"], postgresFlags: ["-h", "127.0.0.1"] });
let app, browser;
try {
  await database.initialise(); await database.start();
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { windowsHide: true, env: { ...process.env,
    PGHOST: "127.0.0.1", PGPORT: String(pgPort), PGUSER: "postgres", PGPASSWORD: "local-test-only", PGDATABASE: "postgres", ADMIN_PASSWORD: "isolated-test-bootstrap-key",
    BUSINESS_APP_ORIGIN: base, BETTER_AUTH_SECRET: "isolated-test-only-secret-32-characters", TIENDANUBE_ACCESS_TOKEN: "", META_ACCESS_TOKEN: "" }, stdio: ["ignore", "pipe", "pipe"] });
  let appOutput = "";
  app.stdout.on("data", chunk => { appOutput += chunk; }); app.stderr.on("data", chunk => { appOutput += chunk; });
  for (let i = 0; i < 80; i++) {
    if (app.exitCode !== null) throw new Error(appOutput);
    try { if ((await fetch(`${base}/ingresar`)).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  const signup = await fetch(`${base}/api/admin/bootstrap`, { method: "POST", headers: { origin: base, "content-type": "application/json" }, body: JSON.stringify({ name: "Fixture", email: "fixture@example.com", password: "isolated-test-personal-password", adminPassword: "isolated-test-bootstrap-key", rememberMe: true }) });
  assert.equal(signup.status, 200, await signup.text());
  const cookies = signup.headers.getSetCookie().map(cookie => cookie.split(";")[0]).filter(cookie => !cookie.endsWith("="));
  const cookie = cookies.join("; ");
  async function api(path, body, method = body ? "POST" : "GET") {
    const response = await fetch(`${base}${path}`, { method, headers: { origin: base, cookie, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const result = await response.json(); assert.equal(response.status, 200, JSON.stringify(result)); return result;
  }
  assert.equal((await fetch(`${base}/api/inventario/precios-usd`, { method: "POST", headers: { origin: base } })).status, 401);
  assert.equal((await fetch(`${base}/api/inventario/precios-usd`, { method: "POST", headers: { origin: "https://other.example", cookie } })).status, 403);
  browser = await chromium.launch({ headless: true });
  await mkdir(".impeccable/review", { recursive: true });
  for (const width of [1365, 390]) {
    const name = `Remera USD prueba ${width}`;
    const { item } = await api("/api/inventario", { nombre: name, cantidadInicial: 3, cantidadVendida: 0, precioVentaARS: 75000, costoUnitARS: 25000, origen: "manual", estado: "en_deposito" });
    const context = await browser.newContext({ viewport: { width, height: 1000 } });
    await context.addCookies(cookies.map(value => { const index = value.indexOf("="); return { name: value.slice(0, index), value: value.slice(index + 1), url: base }; }));
    const page = await context.newPage(); page.setDefaultTimeout(10000);
    const errors = []; let storeWrites = 0, failBlue = false;
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/tiendanube/") && request.method() !== "GET") storeWrites++; });
    await page.route("https://dolarapi.com/**", route => route.fulfill({ status: failBlue ? 503 : 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify([{ casa: "blue", venta: 1500 }]) }));
    await page.goto(`${base}/inventario`);
    await page.getByRole("button", { name, exact: true }).filter({ visible: true }).click();
    const editor = page.getByRole("main", { name: "Editar producto", exact: true });
    await editor.getByRole("tab", { name: /^Costos y precio/ }).click();
    await editor.getByRole("radio", { name: "Precio base en USD" }).check();
    await editor.getByRole("button", { name: "Consultar blue venta" }).click();
    await page.waitForFunction(() => document.querySelector('input[id="dólar-para-venta-(ars-por-usd)"]')?.value === "1500");
    await editor.getByRole("button", { name: "Convertir precio actual a USD" }).click();
    assert.equal(await editor.getByLabel("Precio venta USD", { exact: true }).inputValue(), "50");
    assert.equal(await editor.getByLabel("Precio venta ARS", { exact: true }).inputValue(), "75000");
    await page.screenshot({ path: `.impeccable/review/inventory-usd-editor-${width}.png`, fullPage: true });
    await editor.getByRole("button", { name: "Guardar cambios", exact: true }).click();
    await editor.waitFor({ state: "hidden" });
    const saved = (await api(`/api/inventario/${item.id}`)).item;
    assert.equal(saved.precioVentaUSD, 50); assert.equal(saved.precioVentaFxFuente, "blue");
    await page.getByRole("checkbox", { name: `Seleccionar ${name}`, exact: true }).filter({ visible: true }).check();
    const openReprice = () => page.getByRole("button", { name: "Actualizar precios ARS", exact: true }).click();
    await openReprice();
    let dialog = page.getByRole("dialog", { name: "Actualizar precios ARS" });
    failBlue = true;
    await dialog.getByRole("button", { name: "Consultar blue venta" }).click();
    await dialog.getByRole("alert").filter({ hasText: "Ingresá la cotización manualmente" }).waitFor();
    await dialog.getByLabel("Dólar a aplicar (ARS por USD)").fill("1600");
    await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
    assert.equal((await api(`/api/inventario/${item.id}`)).item.precioVentaARS, 75000);
    await openReprice(); dialog = page.getByRole("dialog", { name: "Actualizar precios ARS" });
    await dialog.getByLabel("Dólar a aplicar (ARS por USD)").fill("1600");
    await api(`/api/inventario/${item.id}`, { notas: "Cambio concurrente" }, "PATCH");
    await dialog.getByRole("button", { name: "Confirmar actualización" }).click();
    await dialog.getByRole("alert").filter({ hasText: "cambiaron" }).waitFor();
    assert.equal((await api(`/api/inventario/${item.id}`)).item.precioVentaARS, 75000);
    await dialog.getByRole("button", { name: "Actualizar inventario y volver a revisar" }).click();
    await dialog.waitFor({ state: "hidden" });
    await openReprice(); dialog = page.getByRole("dialog", { name: "Actualizar precios ARS" });
    await dialog.getByLabel("Dólar a aplicar (ARS por USD)").fill("1600");
    await dialog.getByLabel("Redondear nuevos precios a").selectOption("1000");
    await page.screenshot({ path: `.impeccable/review/inventory-usd-preview-${width}.png`, fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await dialog.getByRole("button", { name: "Confirmar actualización" }).click();
    await dialog.waitFor({ state: "hidden" });
    const updated = (await api(`/api/inventario/${item.id}`)).item;
    assert.equal(updated.precioVentaUSD, 50); assert.equal(updated.precioVentaARS, 80000); assert.equal(updated.precioVentaFxARS, 1600);
    assert.equal(updated.costoUnitARS, 25000); assert.equal(updated.cantidadInicial, 3); assert.equal(updated.notas, "Cambio concurrente");
    assert.equal(storeWrites, 0); assert.deepEqual(errors, []);
    await context.close();
    console.log(`${width}px: USD, blue editable, conversión inicial, cancelación, conflicto y actualización real verificados.`);
  }
} finally {
  if (browser) await browser.close();
  if (app && app.exitCode === null) { const ended = new Promise(resolve => app.once("exit", resolve)); app.kill(); await ended; }
  await database.stop();
}
