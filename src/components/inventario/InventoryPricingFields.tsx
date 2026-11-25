"use client";

import { useState } from "react";
import { fetchBlueSale } from "@/lib/fx";
import { PRICE_ROUNDING, priceFromUSD, usdFromARS, type PriceFxSource } from "@/lib/inventory-pricing";
import { fmtARS } from "@/lib/utils";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

export interface PricingForm {
  precioVentaARS: number;
  precioVentaUSD: number | null;
  precioVentaFxARS: number;
  precioVentaFxFuente: PriceFxSource;
  precioVentaRedondeo: number;
}

export function mergePricing<T extends PricingForm>(current: T, patch: Partial<PricingForm>): T {
  const next = { ...current, ...patch };
  if (next.precioVentaUSD !== null) {
    try { next.precioVentaARS = priceFromUSD(next.precioVentaUSD, next.precioVentaFxARS, next.precioVentaRedondeo); }
    catch { /* Preserve the ARS amount while completing required fields. */ }
  }
  return next;
}

export function InventoryPricingFields({ value, onChange }: { value: PricingForm; onChange: (patch: Partial<PricingForm>) => void }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const usdMode = value.precioVentaUSD !== null;
  let calculation = "";
  if (usdMode) {
    try { calculation = `${fmtARS(priceFromUSD(value.precioVentaUSD!, value.precioVentaFxARS, value.precioVentaRedondeo))} por transferencia`; }
    catch { calculation = "Completá USD y cotización para calcular el precio en pesos."; }
  }
  return <div className="space-y-4 rounded-lg border border-[var(--color-border)] p-4">
    <fieldset className="flex flex-wrap gap-x-5 gap-y-3 text-sm">
      <legend className="mb-3 font-medium">Moneda del precio de venta</legend>
      <label className="flex items-center gap-2"><input type="radio" name="inventory-price-mode" checked={!usdMode} onChange={() => onChange({ precioVentaUSD: null })} />Precio fijo en ARS</label>
      <label className="flex items-center gap-2"><input type="radio" name="inventory-price-mode" checked={usdMode} onChange={() => onChange({ precioVentaUSD: 0 })} />Precio base en USD</label>
    </fieldset>
    {usdMode && <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Precio venta USD" type="number" min="0.000001" max="1000000" step="0.000001" value={value.precioVentaUSD || ""} onChange={event => onChange({ precioVentaUSD: Number(event.target.value) })} hint="Este valor se mantiene cuando cambia el dólar." />
        <Input label="Dólar para venta (ARS por USD)" type="number" min="0.01" step="0.01" value={value.precioVentaFxARS || ""} disabled={busy} onChange={event => { onChange({ precioVentaFxARS: Number(event.target.value), precioVentaFxFuente: "manual" }); setNotice("Cotización manual."); }} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" loading={busy} onClick={async () => {
          setBusy(true); setNotice("");
          try { const blue = await fetchBlueSale(); onChange({ precioVentaFxARS: blue.venta, precioVentaFxFuente: "blue" }); setNotice(`Blue venta consultado ${new Date(blue.consultedAt).toLocaleString("es-AR")}. Podés editarlo.`); }
          catch { setNotice("No se pudo consultar el blue. Podés cargar el dólar manualmente."); }
          finally { setBusy(false); }
        }}>Consultar blue venta</Button>
        <Button size="sm" variant="ghost" disabled={busy || value.precioVentaARS <= 0 || value.precioVentaFxARS <= 0} onClick={() => {
          try { onChange({ precioVentaUSD: usdFromARS(value.precioVentaARS, value.precioVentaFxARS) }); setNotice("Base USD calculada desde el precio actual y el dólar elegido. No representa una cotización histórica."); }
          catch { setNotice("Revisá el precio actual y el dólar elegido."); }
        }}>Convertir precio actual a USD</Button>
      </div>
      {notice && <p role="status" className="text-xs text-[var(--color-fg-muted)]">{notice}</p>}
      <label className="block space-y-1 text-sm">Redondear venta ARS a<select aria-label="Redondear venta ARS a" value={value.precioVentaRedondeo} onChange={event => onChange({ precioVentaRedondeo: Number(event.target.value) })} className="block h-10 w-full rounded border border-[var(--color-border)] bg-[var(--color-bg-elevated)] px-3">{PRICE_ROUNDING.map(step => <option key={step} value={step}>{step === 1 ? "Peso entero" : fmtARS(step)}</option>)}</select></label>
      <p className="text-sm font-medium" aria-live="polite">{calculation}</p>
    </>}
    <Input label="Precio venta ARS" type="number" min="0" step="0.01" value={value.precioVentaARS || ""} readOnly={usdMode} onChange={event => onChange({ precioVentaARS: Number(event.target.value) })} hint={usdMode ? "Se calcula desde USD con el dólar elegido al guardar." : "Precio por transferencia. Se mantiene fijo hasta que lo edites."} />
  </div>;
}
