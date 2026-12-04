"use client";
export default function CatalogError({ reset }: { reset: () => void }) {
  return <main className="min-h-screen bg-[#f3f1eb] text-[#203b5c] flex flex-col items-center justify-center gap-6 p-6 text-center"><span className="text-3xl font-bold">PLUG</span><h1 className="text-2xl font-semibold">No pudimos cargar el catálogo</h1><p>Revisá tu conexión y volvé a intentarlo.</p><button onClick={reset} className="rounded-lg bg-[#203b5c] text-white px-4 py-3">Reintentar</button></main>;
}
