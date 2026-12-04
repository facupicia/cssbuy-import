"use client";
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, Play, Search, X } from "lucide-react";
import type { CatalogMedia, CatalogModel, CatalogView } from "@/lib/wholesale";
import styles from "./catalog.module.css";

function Photo({ media, title, thumb = false }: { media: CatalogMedia; title: string; thumb?: boolean }) {
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const source = media.kind === "video" ? media.poster : `${media.url}${thumb ? "?thumb=1" : ""}`;
  if (failed) return <span className={styles.failed}><span>No se pudo cargar la imagen.</span><button type="button" onClick={e => { e.stopPropagation(); setFailed(false); setRetry(n => n + 1); }}>Reintentar</button></span>;
  return <img key={retry} src={`${source}${retry ? `${source?.includes("?") ? "&" : "?"}retry=${retry}` : ""}`} alt={title} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}
function count(model: CatalogModel) {
  const videos = model.media.filter(m => m.kind === "video").length, photos = model.media.length - videos;
  return [photos ? `${photos} ${photos === 1 ? "foto" : "fotos"}` : "", videos ? `${videos} ${videos === 1 ? "video" : "videos"}` : ""].filter(Boolean).join(" · ");
}
export function CatalogViewer({ catalog, preview = false }: { catalog: CatalogView; preview?: boolean }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [selected, setSelected] = useState<CatalogModel | null>(null);
  const [index, setIndex] = useState(0);
  const [videoFailed, setVideoFailed] = useState(false);
  const [touch, setTouch] = useState<number | null>(null);
  const available = catalog.models.filter(m => m.visible && m.media.length);
  const categories = [...new Set(available.map(m => m.category).filter(Boolean))];
  const models = available.filter(m => (!category || m.category === category) && `${m.title} ${m.category}`.toLocaleLowerCase("es").includes(query.toLocaleLowerCase("es")));
  const media = selected?.media[index];
  const go = (delta: number) => { if (selected) { setIndex(n => (n + delta + selected.media.length) % selected.media.length); setVideoFailed(false); } };
  return <div className={styles.catalog}>
    <a href="#modelos" className={styles.skip}>Ir a los modelos</a>
    {preview && <div className={styles.preview}><a href="/mayorista">Volver a administrar</a><span>Vista previa · solo modelos visibles</span></div>}
    <header className={styles.header}><span className={styles.brand}>PLUG<span>Rosario</span></span><span className={styles.headerNote}>Fotos y videos de los modelos</span></header>
    <main className={styles.main}>
      <div className={styles.intro}><h1>{catalog.title}</h1>{catalog.intro && <p>{catalog.intro}</p>}</div>
      <div className={styles.tools}>
        <nav aria-label="Filtrar por categoría" className={styles.categories}><button type="button" aria-pressed={!category} onClick={() => setCategory("")}>Todos los modelos</button>{categories.map(c => <button type="button" key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</button>)}</nav>
        <label className={styles.search}><Search size={18} aria-hidden="true" /><span className="sr-only">Buscar modelo</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar modelo" type="search" /></label>
      </div>
      <section id="modelos" aria-label="Modelos del catálogo" className={styles.grid}>
        {models.map(model => <article key={model.id} className={styles.model}>
          <button type="button" className={styles.cover} aria-label={`Ver fotos y videos de ${model.title}`} onClick={() => { setSelected(model); setIndex(0); setVideoFailed(false); }}>
            {/* Error recovery sits outside this button to keep the markup valid. */}
            <img src={model.media[0].poster || `${model.media[0].url}?thumb=1`} alt={model.title} loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.opacity = "0"; }} />
            <span className={styles.coverFallback}>Abrir galería</span>
            {model.media.some(m => m.kind === "video") && <span className={styles.videoBadge}><Play size={14} fill="currentColor" aria-hidden="true" /> Video</span>}
          </button>
          <div className={styles.caption}><h2><button type="button" onClick={() => { setSelected(model); setIndex(0); setVideoFailed(false); }}>{model.title}</button></h2><p>{count(model)}</p></div>
        </article>)}
      </section>
      {!models.length && <div className={styles.empty}><h2>{available.length ? "No encontramos ese modelo" : "Estamos preparando el catálogo"}</h2><p>{available.length ? "Probá con otro nombre o volvé a ver todos los modelos." : "Volvé a abrir este link más adelante para ver las fotos y videos."}</p>{available.length > 0 && <button type="button" onClick={() => { setQuery(""); setCategory(""); }}>Ver todos los modelos</button>}</div>}
    </main>
    <footer className={styles.footer}><span>PLUG Rosario</span><span>Catálogo de modelos · Consultá disponibilidad al pedir.</span></footer>
    <Dialog.Root open={!!selected} onOpenChange={open => { if (!open) setSelected(null); }}>
      <Dialog.Portal><Dialog.Overlay className={styles.overlay} /><Dialog.Content className={styles.lightbox} onKeyDown={e => { if (e.target instanceof HTMLInputElement || e.target instanceof HTMLVideoElement) return; if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); }}>
        <div className={styles.dialogHeading}><div><Dialog.Title>{selected?.title}</Dialog.Title><Dialog.Description>{selected ? count(selected) : ""}</Dialog.Description></div><Dialog.Close className={styles.iconButton} aria-label="Cerrar galería"><X size={24} /></Dialog.Close></div>
        <div className={styles.stage} onTouchStart={e => setTouch(e.touches[0].clientX)} onTouchEnd={e => { if (media?.kind !== "video" && touch !== null && Math.abs(e.changedTouches[0].clientX - touch) > 60) go(e.changedTouches[0].clientX < touch ? 1 : -1); setTouch(null); }}>
          {media?.kind === "video" ? videoFailed ? <p className={styles.videoError}>No se pudo reproducir el video. <button type="button" onClick={() => setVideoFailed(false)}>Reintentar</button></p> : <video key={media.id} src={media.url} poster={media.poster} controls playsInline preload="metadata" onError={() => setVideoFailed(true)} /> : media && <Photo key={media.id} media={media} title={`${selected?.title}, foto ${index + 1}`} />}
        </div>
        <div className={styles.galleryTools}><button className={styles.iconButton} type="button" disabled={(selected?.media.length ?? 0) <= 1} onClick={() => go(-1)} aria-label="Archivo anterior"><ChevronLeft /></button><span aria-live="polite">{index + 1} de {selected?.media.length}</span><button className={styles.iconButton} type="button" disabled={(selected?.media.length ?? 0) <= 1} onClick={() => go(1)} aria-label="Archivo siguiente"><ChevronRight /></button></div>
        <div className={styles.thumbnails}>{selected?.media.map((m, n) => <button key={m.id} type="button" aria-label={`Ver ${m.kind === "video" ? "video" : "foto"} ${n + 1}`} aria-pressed={index === n} onClick={() => { setIndex(n); setVideoFailed(false); }}><img src={m.poster || `${m.url}?thumb=1`} alt="" loading="lazy" referrerPolicy="no-referrer" />{m.kind === "video" && <Play size={16} aria-hidden="true" />}</button>)}</div>
      </Dialog.Content></Dialog.Portal>
    </Dialog.Root>
  </div>;
}
