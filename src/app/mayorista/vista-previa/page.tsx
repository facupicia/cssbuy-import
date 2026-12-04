"use client";
import { useEffect, useState } from "react";
import { CatalogViewer } from "@/components/mayorista/CatalogViewer";
import { catalogRequest } from "@/lib/wholesale-client";
import type { CatalogView } from "@/lib/wholesale";
export default function CatalogPreviewPage() {
  const [catalog, setCatalog] = useState<CatalogView | null>(null), [error, setError] = useState("");
  useEffect(() => { catalogRequest("/api/mayorista").then(setCatalog).catch(e => setError(e.message)); }, []);
  if (!catalog) return <main className="p-8"><a href="/mayorista" className="underline">Volver al catálogo</a><p className="mt-6" role="status">{error || "Cargando vista previa…"}</p>{error && <button className="mt-4 underline" onClick={() => window.location.reload()}>Reintentar</button>}</main>;
  return <CatalogViewer catalog={catalog} preview />;
}
