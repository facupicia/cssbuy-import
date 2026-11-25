"use client";

import { useState } from "react";
import type { InventoryItem } from "@/lib/types";
import { priceFromUSD, PRICE_ROUNDING, type PriceFxSource } from "@/lib/inventory-pricing";
import { fetchBlueSale } from "@/lib/fx";
import { fetcherPost, FetchError } from "@/lib/fetcher";
import { fmtARS, fmtUSD } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export function RepriceUSDDialog({ items, onClose, onDone }: { items: InventoryItem[]; onClose: () => void; onDone: () => Promise<void> }) {
  const [fx, setFx] = useState(0);
  const [fuente, setFuente] = useState<PriceFxSource>("manual");
  const [redondeo, setRedondeo] = useState(1);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const candidates = items.filter(item => item.precioVentaUSD != null);
  const preview = candidates.map(item => {
    try { return { item, next: priceFromUSD(item.precioVentaUSD!, fx, redondeo), valid: true }; }
    catch { return { item, next: 0, valid: false }; }
  });
  const validation = candidates.length > 500 ? "Seleccioná hasta 500 productos por actualización."
    : candidates.some(item => !item.revision) ? "Actualizá el inventario para revisar esta selección."
    : preview.some(row => !row.valid) ? "Ingresá una cotización válida para revisar los nuevos precios." : "";
  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto">
      <DialogHeader><DialogTitle>Actualizar precios ARS</DialogTitle><DialogDescription>Aplicá un dólar a los precios base en USD. Revisá el antes y después antes de confirmar.</DialogDescription></DialogHeader>
      <p className="text-sm">{candidates.length} productos con base USD en la selección.{items.length > candidates.length ? ` ${items.length - candidates.length} con precio fijo en ARS conservan su valor.` : ""}</p>
      {!candidates.length ? <p className="text-sm text-[var(--color-fg-muted)]">Abrí una ficha y elegí Precio base en USD para habilitar las actualizaciones por dólar.</p> : <>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Dólar a aplicar (ARS por USD)" type="number" min="0.01" step="0.01" disabled={busy || saving} value={fx || ""} onChange={event => { setFx(Number(event.target.value)); setFuente("manual"); setNotice("Cotización manual."); setError(""); }} />
          <label className="space-y-1 text-sm">Redondear a<select aria-label="Redondear nuevos precios a" disabled={saving} value={redondeo} onChange={event => setRedondeo(Number(event.target.value))} className="block h-9 w-full rounded border border-[var(--color-border)] bg-[var(--color-bg-elevated)] px-3">{PRICE_ROUNDING.map(step => <option key={step} value={step}>{step === 1 ? "Peso entero" : fmtARS(step)}</option>)}</select></label>
        </div>
        <Button size="sm" variant="outline" loading={busy} disabled={saving} onClick={async () => {
          setBusy(true); setError("");
          try { const blue = await fetchBlueSale(); setFx(blue.venta); setFuente("blue"); setNotice(`Blue venta consultado ${new Date(blue.consultedAt).toLocaleString("es-AR")}.`); }
          catch { setError("No se pudo consultar el blue. Ingresá la cotización manualmente."); }
          finally { setBusy(false); }
        }}>Consultar blue venta</Button>
        {notice && <p role="status" className="text-xs text-[var(--color-fg-muted)]">{notice}</p>}
        {validation && <p className="text-sm text-[var(--color-fg-muted)]">{validation}</p>}
        <ul className="max-h-72 divide-y divide-[var(--color-border)] overflow-y-auto rounded-lg border border-[var(--color-border)] px-3" aria-label="Vista previa de precios">
          {preview.map(({ item, next }) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><div className="min-w-0"><p className="break-words font-medium">{item.nombre}</p><p className="text-xs text-[var(--color-fg-muted)]">{item.variante || item.sku} · {fmtUSD(item.precioVentaUSD!)}</p></div><p className="shrink-0 tabular-nums">{fmtARS(item.precioVentaARS)} → <strong>{validation ? "—" : fmtARS(next)}</strong></p></li>)}
        </ul>
      </>}
      <p className="text-xs text-[var(--color-fg-muted)]">Se actualiza el inventario. Las ventas históricas conservan su importe. Para llevar estos precios a Tiendanube, usá el flujo de publicación.</p>
      {error && <p role="alert" className="text-sm text-[var(--color-danger)]">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2"><Button variant="ghost" disabled={saving} onClick={onClose}>Cancelar</Button><Button disabled={busy || !candidates.length || !!validation || conflict} loading={saving} onClick={async () => {
        setSaving(true); setError("");
        try {
          await fetcherPost("/api/inventario/precios-usd", { rows: candidates.map(item => ({ id: item.id, revision: item.revision })), fx, fuente, redondeo });
          await onDone(); onClose();
        } catch (caught) {
          setError(caught instanceof FetchError ? caught.info?.error || "No se pudieron actualizar los precios." : "No se pudieron actualizar los precios.");
          if (caught instanceof FetchError && caught.status === 409) setConflict(true);
        } finally { setSaving(false); }
      }}>Confirmar actualización</Button></div>
      {conflict && <Button variant="outline" onClick={async () => { await onDone(); onClose(); }}>Actualizar inventario y volver a revisar</Button>}
    </DialogContent>
  </Dialog>;
}
