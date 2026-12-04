import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicCatalog } from "@/lib/wholesale-db";
import { CatalogViewer } from "@/components/mayorista/CatalogViewer";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Catálogo mayorista | PLUG Rosario", description: "Recorré las fotos y videos de los modelos de PLUG Rosario.", robots: { index: false, follow: false }, referrer: "no-referrer", openGraph: { title: "Catálogo mayorista | PLUG Rosario", description: "Fotos y videos de los modelos de PLUG.", type: "website" } };
export default async function CatalogPage({ params }: { params: Promise<{ token: string }> }) {
  const catalog = await publicCatalog((await params).token);
  if (!catalog) notFound();
  return <CatalogViewer catalog={catalog} />;
}
