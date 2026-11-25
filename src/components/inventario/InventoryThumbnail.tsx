"use client";

import { useState } from "react";
import { Boxes, ImageOff } from "lucide-react";
import { cn } from "@/lib/cn";

type Props = { src: string | null | undefined; productName: string; className?: string };

export function InventoryThumbnail(props: Props) {
  return <Thumbnail key={props.src ?? ""} {...props} />;
}

function Thumbnail({ src, productName, className }: Props) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const classes = cn("h-11 w-11 shrink-0 rounded border border-[var(--color-border)] object-cover", className);
  if (!src) return <span className={cn(classes, "inline-flex items-center justify-center bg-[var(--color-bg-muted)]")}><Boxes className="h-4 w-4 text-[var(--color-fg-subtle)]" aria-hidden="true" /><span className="sr-only">Sin foto de {productName}</span></span>;
  if (failed) return <button type="button" className={cn(classes, "inline-flex flex-col items-center justify-center gap-0.5 bg-[var(--color-bg-muted)] text-[var(--color-fg-muted)] hover:bg-[var(--color-bg-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2")} title={`No se pudo cargar la foto de ${productName}. Reintentar`} aria-label={`Reintentar foto de ${productName}`} onClick={() => { setAttempt(value => value + 1); setFailed(false); }}><ImageOff className="h-3 w-3" aria-hidden="true" /><span className="text-[8px] leading-none">Reintentar</span></button>;
  // Revalidate the private route on manual retry; keep signed provider URLs intact.
  const retrySrc = attempt && src.startsWith("/api/inventario/") ? `${src}${src.includes("?") ? "&" : "?"}_retry=${attempt}` : src;
  // eslint-disable-next-line @next/next/no-img-element
  return <img key={attempt} src={retrySrc} loading="lazy" decoding="async" referrerPolicy="no-referrer" alt={`Foto de ${productName}`} className={classes} onError={() => setFailed(true)} />;
}
