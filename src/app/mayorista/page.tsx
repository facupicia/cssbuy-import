import type { Metadata } from "next";
import { CatalogManager } from "@/components/mayorista/CatalogManager";
export const metadata: Metadata = { title: "Catálogo mayorista | PLUG" };
export default function WholesalePage() { return <CatalogManager />; }
