export async function catalogRequest(url: string, init?: RequestInit) {
  let response: Response;
  try { response = await fetch(url, { cache: "no-store", ...init }); }
  catch { throw new Error("Se perdió la conexión. Reintentá cuando tengas señal."); }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "No se pudo completar la operación. Reintentá.");
  return data;
}
export async function catalogPhoto(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 20 * 1024 * 1024) throw new Error("Usá fotos JPG, PNG o WebP de hasta 20 MB.");
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error("No se pudo abrir la foto. Probá exportarla como JPG."); }
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("El navegador no pudo preparar la foto.");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [.86, .72, .58, .44]) {
      const photo = canvas.toDataURL("image/webp", quality);
      if (photo.length <= 700_000) return photo;
    }
    throw new Error("La foto pesa demasiado. Elegí una versión de menor tamaño.");
  } finally { bitmap.close(); }
}
export async function catalogVideo(file: File, progress: (value: string) => void) {
  const url = "/api/mayorista/videos";
  const start = await catalogRequest(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, size: file.size }) });
  try {
    for (let part = 0; part < start.parts; part++) {
      const bytes = file.slice(part * start.chunkBytes, Math.min(file.size, (part + 1) * start.chunkBytes));
      for (let attempt = 0; ; attempt++) {
        try { await catalogRequest(`${url}?id=${start.id}&part=${part}`, { method: "PUT", body: bytes }); break; }
        catch (e) { if (attempt >= 2) throw e; await new Promise(r => setTimeout(r, 1000)); }
      }
      progress(`Subiendo video · ${Math.round((part + 1) / start.parts * 100)}%`);
    }
    await catalogRequest(`${url}?id=${start.id}`, { method: "POST" });
    progress("Preparando video para el catálogo…");
    for (let attempt = 0; attempt < 100; attempt++) {
      const status = await catalogRequest(`${url}?id=${start.id}`);
      if (status.status === "ready") return start.id as string;
      if (status.status === "failed") throw new Error(status.error || "No se pudo preparar el video.");
      await new Promise(r => setTimeout(r, 2000));
    }
    throw new Error("El video está tardando demasiado. Esperá unos minutos y volvé a subirlo.");
  } catch (e) {
    await catalogRequest(`${url}?id=${start.id}`, { method: "DELETE" }).catch(() => {});
    throw e;
  }
}
