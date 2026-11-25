import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright";
import sharp from "sharp";

const { outputFiles } = await build({
  absWorkingDir: process.cwd(), tsconfig: "tsconfig.json",
  stdin: { contents: `import React from "react";
    import { createRoot } from "react-dom/client";
    import { InventoryThumbnail } from "./src/components/inventario/InventoryThumbnail";
    const root = createRoot(document.getElementById("root"));
    window.showPhoto = src => root.render(<InventoryThumbnail src={src} productName="Remera de prueba" />);`,
    loader: "tsx", resolveDir: process.cwd() },
  bundle: true, write: false, platform: "browser", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
});
const png = await sharp({ create: { width: 32, height: 32, channels: 3, background: "white" } }).png().toBuffer();
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  let available = false;
  let lastPhotoUrl = "";
  await page.route("https://panel.example/**", async route => {
    const request = route.request();
    if (request.resourceType() === "document") return route.fulfill({ contentType: "text/html", body: '<main id="root"></main>' });
    lastPhotoUrl = request.url();
    assert.equal(request.headers().referer, undefined);
    return available ? route.fulfill({ contentType: "image/png", body: png }) : route.fulfill({ status: 404 });
  });
  await page.goto("https://panel.example/inventario");
  await page.addScriptTag({ content: outputFiles[0].text });
  await page.evaluate(() => window.showPhoto("/api/inventario/test/photos/0?v=test&size=thumb"));
  const retry = page.getByRole("button", { name: "Reintentar foto de Remera de prueba" });
  await retry.waitFor();
  assert.equal(await retry.isVisible(), true);
  assert.equal(await retry.textContent(), "Reintentar");
  available = true;
  await retry.click();
  const image = page.getByRole("img", { name: "Foto de Remera de prueba" });
  await image.waitFor();
  await page.waitForFunction(() => document.querySelector("img")?.naturalWidth === 32);
  assert.match(lastPhotoUrl, /_retry=1/);
  assert.equal(await image.getAttribute("referrerpolicy"), "no-referrer");
  available = false;
  await page.evaluate(() => window.showPhoto("/api/inventario/test/photos/1?v=new"));
  await retry.waitFor();
  available = true;
  await page.evaluate(() => window.showPhoto("/api/inventario/test/photos/2?v=new"));
  await image.waitFor();
  await page.waitForFunction(() => document.querySelector("img")?.naturalWidth === 32);
  assert.equal(await retry.count(), 0);
  await page.evaluate(() => window.showPhoto(null));
  await page.getByText("Sin foto de Remera de prueba").waitFor({ state: "attached" });
  console.log("Miniatura: fallo visible, reintento con recuperación, cambio de foto, ausencia de foto y privacidad OK");
} finally { await browser.close(); }
