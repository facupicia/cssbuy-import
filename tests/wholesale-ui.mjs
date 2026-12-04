import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { spawn, execFileSync } from "node:child_process";
import EmbeddedPostgres from "embedded-postgres";
import sharp from "sharp";

// Disposable database and synthetic product photos; never use the commercial database.
async function freePort() { const server = createServer(); await new Promise(r => server.listen(0, "127.0.0.1", r)); const port = server.address().port; await new Promise(r => server.close(r)); return port; }
const port = await freePort(), pgPort = await freePort(), base = `http://localhost:${port}`;
const root = await mkdtemp(join(tmpdir(), "plug-catalog-ui-"));
const database = new EmbeddedPostgres({ databaseDir: join(root, "pg"), port: pgPort, user: "postgres", password: "local-test-only", persistent: false, onLog() {}, onError() {}, initdbFlags: ["--encoding=UTF8", "--locale=C"], postgresFlags: ["-h", "127.0.0.1"] });
let app, browser;
let output = "";
try {
  await database.initialise(); await database.start();
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { windowsHide: true, env: { ...process.env, PGHOST: "127.0.0.1", PGPORT: String(pgPort), PGUSER: "postgres", PGPASSWORD: "local-test-only", PGDATABASE: "postgres", ADMIN_PASSWORD: "isolated-test-bootstrap-key", BUSINESS_APP_ORIGIN: base, BETTER_AUTH_SECRET: "isolated-test-only-secret-32-characters", STORE_VIDEO_DIR: join(root, "videos"), META_ACCESS_TOKEN: "", TIENDANUBE_ACCESS_TOKEN: "" }, stdio: ["ignore", "pipe", "pipe"] });
  app.stdout.on("data", b => { output += b; }); app.stderr.on("data", b => { output += b; });
  for (let i = 0; i < 100; i++) { if (app.exitCode !== null) throw new Error(output); try { if ((await fetch(`${base}/ingresar`)).ok) break; } catch {} await new Promise(r => setTimeout(r, 250)); }
  const signup = await fetch(`${base}/api/admin/bootstrap`, { method: "POST", headers: { origin: base, "Content-Type": "application/json" }, body: JSON.stringify({ name: "Prueba", email: "catalog-ui@example.com", password: "isolated-test-personal-password", adminPassword: "isolated-test-bootstrap-key", rememberMe: true }) });
  assert.equal(signup.status, 200, await signup.clone().text());
  const cookies = signup.headers.getSetCookie().map(c => c.split(";")[0]).filter(c => !c.endsWith("=")), cookie = cookies.join("; ");
  async function api(path, body, method = body ? "POST" : "GET") { const response = await fetch(base + path, { method, headers: { origin: base, cookie, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }); const data = await response.json(); assert.equal(response.status, 200, JSON.stringify(data)); return data; }
  const photo = async (color, detail = "PLUG") => sharp(Buffer.from(`<svg width="720" height="900" xmlns="http://www.w3.org/2000/svg"><rect width="720" height="900" fill="#ffffff"/><path d="M245 155 L305 125 Q360 170 415 125 L475 155 L620 290 L530 390 L475 345 L475 735 L245 735 L245 345 L190 390 L100 290 Z" fill="${color}"/><path d="M305 125 Q360 210 415 125" fill="none" stroke="#ffffff" stroke-width="8" opacity=".5"/><text x="360" y="400" text-anchor="middle" font-family="sans-serif" font-size="50" font-weight="bold" fill="#f3f1eb">${detail}</text><text x="360" y="835" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#64748b">Imagen de prueba</text></svg>`)).png().toBuffer();
  const image = await photo("#203b5c");
  const { item } = await api("/api/inventario", { nombre: "Remera azul de prueba", precioVentaARS: 78901, costoUnitARS: 12345, cantidadInicial: 3, cantidadVendida: 0, origen: "manual", estado: "en_deposito", imagen: `data:image/png;base64,${image.toString("base64")}`, notas: "DATO_PRIVADO" });
  browser = await chromium.launch({ headless: true }); await mkdir(".impeccable/review", { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addCookies(cookies.map(c => { const index = c.indexOf("="); return { name: c.slice(0, index), value: c.slice(index + 1), url: base }; }));
  const page = await context.newPage(); page.setDefaultTimeout(12000); const errors = []; page.on("pageerror", e => errors.push(e.message));
  await page.goto(`${base}/mayorista`);
  await page.getByRole("heading", { name: "Catálogo mayorista", exact: true }).waitFor();
  await page.getByRole("heading", { name: "Las fotos de tus remeras, en un solo lugar." }).waitFor();
  await page.getByRole("button", { name: "Traer del inventario", exact: true }).click();
  await page.getByRole("checkbox", { name: "Remera azul de prueba" }).check();
  await page.getByRole("button", { name: "Traer 1 modelos", exact: true }).click();
  await page.getByRole("button", { name: /Remera azul de prueba.*Oculto/ }).click();
  assert.equal(await page.getByLabel("Mostrar en el catálogo").isChecked(), false);
  const extra = await photo("#203b5c", "DETALLE");
  await page.getByLabel("Elegir fotos y videos").setInputFiles({ name: "detalle.png", mimeType: "image/png", buffer: extra });
  await page.getByRole("button", { name: "Usar de portada" }).waitFor();
  await page.getByRole("button", { name: "Usar de portada" }).click();
  await page.getByLabel("Nombre del modelo").fill("Remera estampa azul");
  await page.getByLabel("Categoría o marca").fill("Estampas");
  await page.getByRole("button", { name: "Guardar nombre y categoría" }).click();
  await page.getByLabel("Mostrar en el catálogo").click();
  await page.waitForFunction(() => document.querySelector('input[type="checkbox"]')?.checked);
  await page.getByRole("button", { name: "Volver a los modelos" }).click();
  await page.getByRole("button", { name: "Activar link", exact: true }).click();
  await page.getByRole("button", { name: "Pausar link", exact: true }).waitFor();
  const link = await page.getByRole("textbox", { name: "Link del catálogo" }).inputValue();
  assert.ok(link.startsWith(base + "/catalogo/"));
  let state = await api("/api/mayorista");
  // Populate several fixtures to exercise the full product grid and filters.
  async function mutate(body) { state = await api("/api/mayorista", { ...body, revision: state.revision }); }
  for (const [title, color, category] of [["Remera bordada crema", "#b9a78a", "Bordadas"], ["Remera estampa negra", "#252525", "Estampas"], ["Remera gris", "#70767a", "Básicas"], ["Remera verde", "#516851", "Básicas"], ["Remera bordada azul", "#203b5c", "Bordadas"]]) {
    await mutate({ action: "create", title, category }); const id = state.models.at(-1).id;
    await mutate({ action: "addMedia", modelId: id, photo: `data:image/png;base64,${(await photo(color)).toString("base64")}` });
    await mutate({ action: "model", modelId: id, title, category, visible: true });
  }
  await mutate({ action: "settings", title: "Catálogo mayorista", intro: "Vista previa con datos de prueba. Abrí un modelo para ver todas sus fotos.", enabled: true });
  await page.reload();
  await page.getByRole("button", { name: /Remera estampa azul.*Visible/ }).waitFor();
  await page.waitForFunction(() => [...document.images].every(i => i.complete && i.naturalWidth > 0));
  await page.screenshot({ path: ".impeccable/review/catalog-admin-desktop.png", fullPage: true });
  const guest = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const publicPage = await guest.newPage(); publicPage.on("pageerror", e => errors.push(e.message));
  let sessionRequests = 0; publicPage.on("request", r => { if (r.url().includes("/api/auth/")) sessionRequests++; });
  assert.equal((await publicPage.goto(link)).status(), 200);
  await publicPage.getByRole("button", { name: "Ver fotos y videos de Remera estampa azul", exact: true }).waitFor();
  await publicPage.waitForFunction(() => [...document.images].every(i => i.complete && i.naturalWidth > 0));
  assert.equal(await publicPage.getByRole("article").count(), 6);
  assert.equal(sessionRequests, 0); assert.ok(!publicPage.url().includes("ingresar"));
  assert.ok(!(await publicPage.content()).includes("DATO_PRIVADO")); assert.ok(!(await publicPage.content()).includes("78901"));
  await publicPage.screenshot({ path: ".impeccable/review/catalog-desktop.png", fullPage: true });
  await publicPage.getByRole("button", { name: "Ver fotos y videos de Remera estampa azul", exact: true }).click();
  await publicPage.getByRole("dialog").waitFor();
  await publicPage.getByRole("button", { name: "Archivo siguiente" }).click();
  await publicPage.getByText("2 de 2", { exact: true }).waitFor();
  await publicPage.keyboard.press("ArrowLeft"); await publicPage.getByText("1 de 2", { exact: true }).waitFor();
  await publicPage.screenshot({ path: ".impeccable/review/catalog-gallery-desktop.png" });
  await publicPage.keyboard.press("Escape"); await publicPage.getByRole("dialog").waitFor({ state: "hidden" });
  await publicPage.getByRole("button", { name: "Bordadas", exact: true }).click(); assert.equal(await publicPage.getByRole("article").count(), 2);
  await publicPage.getByRole("searchbox", { name: "Buscar modelo" }).fill("no existe"); await publicPage.getByText("No encontramos ese modelo").waitFor();
  await publicPage.getByRole("button", { name: "Ver todos los modelos", exact: true }).click(); assert.equal(await publicPage.getByRole("article").count(), 6);
  for (const width of [390, 320]) {
    await publicPage.setViewportSize({ width, height: 844 });
    assert.ok(await publicPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await publicPage.screenshot({ path: `.impeccable/review/catalog-mobile-${width}.png`, fullPage: true });
    await publicPage.getByRole("button", { name: "Ver fotos y videos de Remera estampa azul", exact: true }).click();
    await publicPage.screenshot({ path: `.impeccable/review/catalog-gallery-mobile-${width}.png` });
    const dialog = publicPage.getByRole("dialog"), bounds = await dialog.boundingBox(); assert.ok(bounds.width <= width && bounds.y >= 0 && bounds.y + bounds.height <= 844);
    await publicPage.getByRole("button", { name: "Cerrar galería" }).click();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: ".impeccable/review/catalog-admin-mobile.png", fullPage: true });
  await page.getByRole("button", { name: "Nuevo modelo", exact: true }).click();
  await page.getByLabel("Nombre del modelo").fill("Modelo desde el celular");
  await page.getByRole("button", { name: "Crear y agregar fotos" }).click();
  await page.getByLabel("Elegir fotos y videos").setInputFiles({ name: "celular.png", mimeType: "image/png", buffer: image });
  await page.getByRole("button", { name: "Eliminar archivo 1" }).waitFor();
  await page.getByLabel("Mostrar en el catálogo").click();
  await page.waitForFunction(() => document.querySelector('input[type="checkbox"]')?.checked);
  if (process.env.FFMPEG_PATH && process.env.FFPROBE_PATH) {
    const fixture = join(root, "fixture.mp4");
    execFileSync(process.env.FFMPEG_PATH, ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x203b5c:s=320x480:d=1", "-c:v", "libx264", "-pix_fmt", "yuv420p", fixture], { windowsHide: true });
    await page.getByLabel("Elegir fotos y videos").setInputFiles(fixture);
    await page.getByRole("button", { name: "Eliminar archivo 2" }).waitFor({ timeout: 60000 });
    const uploaded = await api("/api/mayorista"); const videoModel = uploaded.models.find(m => m.title === "Modelo desde el celular"), video = videoModel.media.find(m => m.kind === "video");
    const videoUrl = video.url.replace("/api/mayorista/media", `/api/catalogo/${uploaded.token}/media`);
    const partial = await fetch(base + videoUrl, { headers: { range: "bytes=0-99" } }); assert.equal(partial.status, 206); assert.equal((await partial.arrayBuffer()).byteLength, 100);
    await publicPage.goto(link); await publicPage.getByRole("button", { name: "Ver fotos y videos de Modelo desde el celular", exact: true }).click();
    await publicPage.getByRole("button", { name: "Ver video 2", exact: true }).click();
    await publicPage.waitForFunction(() => document.querySelector("video")?.readyState >= 1);
    await publicPage.locator("video").evaluate(v => v.play());
    await publicPage.waitForFunction(() => document.querySelector("video")?.currentTime > 0);
    await publicPage.screenshot({ path: ".impeccable/review/catalog-video-mobile.png" });
    await publicPage.getByRole("button", { name: "Cerrar galería" }).click();
    await page.getByRole("button", { name: "Eliminar archivo 2" }).click(); await page.getByRole("button", { name: "Eliminar del catálogo", exact: true }).click();
    await page.getByRole("button", { name: "Eliminar archivo 2" }).waitFor({ state: "hidden" });
  }
  await page.waitForFunction(() => [...document.images].every(i => i.complete && i.naturalWidth > 0));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: ".impeccable/review/catalog-editor-mobile.png", fullPage: true });
  await page.getByRole("button", { name: "Eliminar archivo 1" }).click();
  await page.getByRole("button", { name: "Eliminar del catálogo", exact: true }).click();
  await page.getByText("Agregá las fotos de este modelo", { exact: true }).waitFor(); assert.equal(await page.getByLabel("Mostrar en el catálogo").isChecked(), false);
  await page.getByRole("button", { name: "Volver a los modelos" }).click();
  await page.getByRole("button", { name: "Pausar link", exact: true }).click();
  await page.getByRole("button", { name: "Activar link", exact: true }).waitFor();
  assert.equal((await publicPage.goto(link)).status(), 404); await publicPage.getByText("Este catálogo no está disponible", { exact: true }).waitFor();
  const denied = await fetch(base + "/mayorista", { redirect: "manual" }); assert.equal(denied.status, 307);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ success: true, viewports: [1440, 390, 320], verified: ["inventory import", "mobile photo upload", "cover", "visibility", "public access without session refresh", "gallery and keyboard", "category and search", "no business fields", "paused 404", "responsive"], screenshots: ".impeccable/review/catalog-*.png" }));
} catch (e) { console.error(output.slice(-3000)); throw e; }
finally { if (browser) await browser.close(); if (app) { app.kill(); await new Promise(r => app.once("close", r)); } await database.stop(); }
