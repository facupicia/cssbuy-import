"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import { Copy, ExternalLink, ImagePlus, Plus, Search, Trash2 } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { UnsavedNavigationGuard } from "@/components/admin/UnsavedNavigationGuard";
import { catalogPhoto, catalogVideo, catalogRequest } from "@/lib/wholesale-client";
import { MAX_MODEL_MEDIA, type CatalogWorkspace, type CatalogModel } from "@/lib/wholesale";

const box = "rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-4 sm:p-6";
type Mutate = (body: Record<string, unknown>) => Promise<CatalogWorkspace>;
function ModelEditor({ model, mutate, busy, setBusy, setError, back }: { model: CatalogModel; mutate: Mutate; busy: boolean; setBusy: (v: boolean) => void; setError: (v: string) => void; back: () => void }) {
  const [title, setTitle] = useState(model.title), [category, setCategory] = useState(model.category);
  const [progress, setProgress] = useState("");
  const [remove, setRemove] = useState<string | null>(null);
  const [leave, setLeave] = useState(false);
  const files = useRef<HTMLInputElement>(null);
  const dirty = title !== model.title || category !== model.category;
  async function action(body: Record<string, unknown>) {
    setBusy(true); setError("");
    try { await mutate({ modelId: model.id, ...body }); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function upload(list: File[]) {
    if (!list.length) return;
    if (list.length + model.media.length > MAX_MODEL_MEDIA) { setError(`Cada modelo admite hasta ${MAX_MODEL_MEDIA} fotos y videos.`); return; }
    setBusy(true); setError("");
    let saved = 0;
    try {
      for (const file of list) {
        setProgress(`Preparando ${saved + 1} de ${list.length}: ${file.name}`);
        const video = file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v)$/i.test(file.name);
        const payload = video ? { uploadId: await catalogVideo(file, setProgress) } : { photo: await catalogPhoto(file) };
        await mutate({ action: "addMedia", modelId: model.id, ...payload }); saved++;
      }
    } catch (e) { setError(`${saved ? `Se guardaron ${saved} de ${list.length} archivos. ` : ""}${(e as Error).message}`); }
    finally { setBusy(false); setProgress(""); if (files.current) files.current.value = ""; }
  }
  return <>
    <UnsavedNavigationGuard active={dirty || busy} />
    <div className="flex flex-wrap items-center justify-between gap-4"><Button disabled={busy} onClick={() => dirty ? setLeave(true) : back()}>Volver a los modelos</Button><Button variant="ghost" disabled={busy} icon={<Trash2 size={16} />} onClick={() => setRemove("model")}>Eliminar modelo</Button></div>
    <section className={box} aria-label="Editar modelo">
      <h2 className="text-xl font-semibold mb-6">{model.title}</h2>
      <form onSubmit={e => { e.preventDefault(); void action({ action: "model", title, category, visible: model.visible }); }}>
        <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2"><Input label="Nombre del modelo" maxLength={120} required value={title} onChange={e => setTitle(e.target.value)} /><Input label="Categoría o marca" placeholder="Por ejemplo: Bape" maxLength={60} value={category} onChange={e => setCategory(e.target.value)} /></fieldset>
        <div className="mt-4 flex flex-wrap items-center gap-4"><Button type="submit" disabled={busy || !dirty}>Guardar nombre y categoría</Button><label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={model.visible} disabled={busy || !model.media.length || dirty} onChange={e => void action({ action: "model", title, category, visible: e.target.checked })} />Mostrar en el catálogo</label></div>
      </form>
      <div className="mt-8 flex flex-wrap items-start justify-between gap-4"><div><h3 className="text-lg font-semibold">Fotos y videos</h3><p className="mt-2 text-sm text-[var(--color-fg-muted)]">El primer archivo es la portada. Podés subir varios a la vez.</p></div><Button disabled={busy || model.media.length >= MAX_MODEL_MEDIA} icon={<ImagePlus size={18} />} onClick={() => files.current?.click()}>Subir fotos o videos</Button></div>
      <input ref={files} type="file" multiple className="sr-only" aria-label="Elegir fotos y videos" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,.m4v" onChange={e => void upload(Array.from(e.target.files ?? []))} disabled={busy} />
      <p className="mt-3 text-sm text-[var(--color-fg-muted)]">Fotos JPG, PNG o WebP hasta 20 MB. Videos MP4, MOV o WebM hasta 100 MB y 3 minutos. Hasta 30 archivos por modelo.</p>
      {progress && <p role="status" className="mt-4 rounded-lg bg-[var(--color-info-soft)] p-4 text-sm text-[var(--color-info)]">{progress} Mantené esta página abierta.</p>}
      {!model.media.length ? <div className="py-12 text-center"><p className="text-lg font-medium">Agregá las fotos de este modelo</p><p className="mt-2 text-sm text-[var(--color-fg-muted)]">Después podés activar “Mostrar en el catálogo”.</p></div> : <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">{model.media.map((media, index) => <div key={media.id} className="min-w-0"><a href={media.url} target="_blank" rel="noreferrer" className="relative block aspect-square overflow-hidden rounded-lg bg-[var(--color-bg-subtle)]" aria-label={`Abrir ${media.kind === "video" ? "video" : "foto"} ${index + 1}`}><img src={media.poster || `${media.url}?thumb=1`} alt={`${title}, ${media.kind === "video" ? "video" : "foto"} ${index + 1}`} className="h-full w-full object-contain" loading="lazy" referrerPolicy="no-referrer" />{media.kind === "video" && <span className="absolute bottom-2 left-2 rounded bg-black px-2 py-1 text-xs text-white">Video</span>}</a><div className="mt-2 flex flex-wrap items-center justify-between gap-2"><button type="button" className="min-h-10 text-sm underline underline-offset-4 disabled:no-underline" disabled={busy || index === 0} onClick={() => void action({ action: "cover", mediaId: media.id })}>{index === 0 ? "Portada" : "Usar de portada"}</button><button type="button" disabled={busy} className="min-h-10 px-2 text-[var(--color-danger)]" aria-label={`Eliminar archivo ${index + 1}`} onClick={() => setRemove(media.id)}><Trash2 size={18} /></button></div></div>)}</div>}
    </section>
    <ConfirmDialog open={!!remove} onOpenChange={v => { if (!v) setRemove(null); }} title={remove === "model" ? "Eliminar modelo del catálogo" : "Quitar archivo del catálogo"} description="Se quitará de este catálogo. Las fotos del inventario se conservan." confirmText="Eliminar del catálogo" onConfirm={() => { const id = remove; setRemove(null); void action(id === "model" ? { action: "deleteModel" } : { action: "deleteMedia", mediaId: id }).then(() => {}); }} />
    <ConfirmDialog open={leave} onOpenChange={setLeave} title="Volver sin guardar" description="El nombre o categoría que editaste todavía no se guardaron." confirmText="Descartar y volver" onConfirm={back} />
  </>;
}

export function CatalogManager() {
  const [state, setState] = useState<CatalogWorkspace | null>(null);
  const latest = useRef<CatalogWorkspace | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [query, setQuery] = useState(""), [selected, setSelected] = useState<string | null>(null);
  const [importing, setImporting] = useState(false), [picked, setPicked] = useState<string[]>([]), [importQuery, setImportQuery] = useState("");
  const [creating, setCreating] = useState(false), [newTitle, setNewTitle] = useState(""), [newCategory, setNewCategory] = useState("");
  const [copied, setCopied] = useState(false), [link, setLink] = useState("");
  const [heading, setHeading] = useState(""), [intro, setIntro] = useState("");
  async function load() {
    setError("");
    try { const data = await catalogRequest("/api/mayorista") as CatalogWorkspace; latest.current = data; setState(data); setHeading(data.title); setIntro(data.intro); setLink(`${window.location.origin}/catalogo/${data.token}`); }
    catch (e) { setError((e as Error).message); }
  }
  useEffect(() => { void load(); }, []);
  const mutate: Mutate = async body => {
    const data = await catalogRequest("/api/mayorista", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, revision: latest.current?.revision }) }) as CatalogWorkspace;
    latest.current = data; setState(data); return data;
  };
  async function act(body: Record<string, unknown>, done?: (data: CatalogWorkspace) => void) {
    setBusy(true); setError("");
    try { const data = await mutate(body); done?.(data); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const model = state?.models.find(m => m.id === selected);
  const settingsDirty = !!state && (heading !== state.title || intro !== state.intro);
  return <><Navbar /><main className="mx-auto max-w-7xl space-y-6 px-4 py-8 pb-28 sm:px-6">
    <UnsavedNavigationGuard active={busy || settingsDirty || (creating && !!newTitle)} />
    <header className="flex flex-wrap items-start justify-between gap-6"><div><h1 className="text-3xl font-semibold tracking-tight">Catálogo mayorista</h1><p className="mt-3 max-w-2xl text-base text-[var(--color-fg-muted)]">Cargá las fotos una vez. Compartí siempre el mismo link.</p></div>{state && <a href="/mayorista/vista-previa" target="_blank" rel="noreferrer" className="flex min-h-10 items-center gap-2 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm hover:bg-[var(--color-bg-subtle)]"><ExternalLink size={16} />Vista previa</a>}</header>
    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-[var(--color-danger-soft)] p-4 text-sm text-[var(--color-danger)]"><p>{error}</p><Button disabled={busy} onClick={() => void load()}>Actualizar catálogo</Button></div>}
    {!state && !error && <div role="status" aria-label="Cargando catálogo" className="space-y-6"><div className="h-32 rounded-xl bg-[var(--color-bg-subtle)] animate-pulse" /><div className="grid grid-cols-2 gap-6 sm:grid-cols-4">{[1, 2, 3, 4].map(n => <div key={n} className="aspect-square rounded-xl bg-[var(--color-bg-subtle)] animate-pulse" />)}</div></div>}
    {state && <>
      {!model && <section className={box} aria-label="Link para compartir"><div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-lg font-semibold">Tu link para compartir</h2><p className="mt-2 text-sm text-[var(--color-fg-muted)]">{state.enabled ? "Activo: quienes tengan el link pueden ver los modelos visibles." : "Pausado: prepará los modelos y activalo cuando esté listo."}</p></div><Button disabled={busy || settingsDirty} onClick={() => void act({ action: "settings", title: state.title, intro: state.intro, enabled: !state.enabled })}>{state.enabled ? "Pausar link" : "Activar link"}</Button></div>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row"><input aria-label="Link del catálogo" className="min-w-0 flex-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-subtle)] px-3 py-2 text-sm" value={link} readOnly onFocus={e => e.target.select()} /><Button variant="primary" disabled={!state.enabled} icon={<Copy size={16} />} onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { setError("No se pudo copiar. Seleccioná el link y copialo manualmente."); } }}>{copied ? "Link copiado" : "Copiar link"}</Button></div><span role="status" className="sr-only">{copied ? "Link copiado" : ""}</span>
        <details className="mt-6"><summary className="cursor-pointer text-sm underline underline-offset-4">Editar título y presentación</summary><form className="mt-4 space-y-4" onSubmit={e => { e.preventDefault(); void act({ action: "settings", title: heading, intro, enabled: state.enabled }); }}><fieldset disabled={busy} className="space-y-4"><Input label="Título del catálogo" value={heading} onChange={e => setHeading(e.target.value)} required maxLength={100} /><label className="block text-sm">Presentación opcional<textarea className="mt-2 block w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-3" rows={3} maxLength={500} value={intro} onChange={e => setIntro(e.target.value)} placeholder="Podés dejar una breve indicación para quienes vean el catálogo." /></label></fieldset><Button type="submit" disabled={busy || !settingsDirty}>Guardar presentación</Button></form></details>
      </section>}
      {model ? <ModelEditor key={model.id} model={model} mutate={mutate} busy={busy} setBusy={setBusy} setError={setError} back={() => setSelected(null)} /> : <>
        <section aria-label="Administrar modelos" className="space-y-6"><div className="flex flex-wrap items-center justify-between gap-4"><h2 className="text-xl font-semibold">Tus modelos <span className="text-[var(--color-fg-muted)] font-normal">({state.models.length})</span></h2><div className="flex flex-wrap gap-3"><Button disabled={busy || settingsDirty} onClick={() => { setImporting(v => !v); setCreating(false); }}>Traer del inventario</Button><Button variant="primary" disabled={busy || settingsDirty} icon={<Plus size={18} />} onClick={() => { setCreating(v => !v); setImporting(false); }}>Nuevo modelo</Button></div></div>
          {creating && <form className={`${box} space-y-4`} onSubmit={e => { e.preventDefault(); void act({ action: "create", title: newTitle, category: newCategory }, data => { setCreating(false); setNewTitle(""); setNewCategory(""); setSelected(data.models[data.models.length - 1].id); }); }}><h3 className="text-lg font-semibold">Crear un modelo</h3><fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2"><Input label="Nombre del modelo" placeholder="Nombre que van a ver tus clientes" value={newTitle} onChange={e => setNewTitle(e.target.value)} required maxLength={120} /><Input label="Categoría o marca" value={newCategory} onChange={e => setNewCategory(e.target.value)} maxLength={60} /></fieldset><div className="flex gap-3"><Button variant="primary" type="submit" disabled={busy}>Crear y agregar fotos</Button><Button disabled={busy} onClick={() => setCreating(false)}>Cancelar</Button></div></form>}
          {importing && <div className={`${box} space-y-4`}><h3 className="text-lg font-semibold">Elegí qué productos traer</h3><p className="text-sm text-[var(--color-fg-muted)]">Se copia el nombre, la categoría y las fotos. Los modelos quedan ocultos hasta que los revises.</p><Input label="Buscar en inventario" value={importQuery} onChange={e => setImportQuery(e.target.value)} /><div className="max-h-96 overflow-y-auto space-y-2">{state.inventory.filter(i => !i.imported && i.title.toLocaleLowerCase("es").includes(importQuery.toLocaleLowerCase("es"))).map(item => <label key={item.id} className="flex cursor-pointer items-center gap-4 rounded-lg bg-[var(--color-bg-subtle)] p-3"><input type="checkbox" className="h-4 w-4 shrink-0" checked={picked.includes(item.id)} disabled={busy || (!picked.includes(item.id) && picked.length >= 30)} onChange={e => setPicked(v => e.target.checked ? [...v, item.id] : v.filter(id => id !== item.id))} /><img src={item.photo!} alt="" className="h-12 w-12 rounded object-contain" loading="lazy" /><span className="text-sm">{item.title}</span></label>)}{!state.inventory.some(i => !i.imported && i.title.toLocaleLowerCase("es").includes(importQuery.toLocaleLowerCase("es"))) && <p className="py-6 text-sm">No hay productos con fotos para traer con esa búsqueda.</p>}</div><div className="flex flex-wrap gap-3"><Button variant="primary" disabled={busy || !picked.length} onClick={() => void act({ action: "import", ids: picked }, () => { setPicked([]); setImporting(false); })}>Traer {picked.length || "productos"} {picked.length ? "modelos" : ""}</Button><Button disabled={busy} onClick={() => setImporting(false)}>Cancelar</Button></div></div>}
          {state.models.length > 0 && <div className="max-w-md"><Input label="Buscar modelo" prefix={<Search size={16} />} value={query} onChange={e => setQuery(e.target.value)} type="search" /></div>}
          {!state.models.length ? <div className="py-12 text-center"><h3 className="text-2xl font-semibold">Las fotos de tus remeras, en un solo lugar.</h3><p className="mx-auto mt-4 max-w-xl text-base text-[var(--color-fg-muted)]">Traé los modelos del inventario o creá uno y subí el material desde tu celular. Este catálogo no muestra precios.</p></div> : <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">{state.models.filter(m => `${m.title} ${m.category}`.toLocaleLowerCase("es").includes(query.toLocaleLowerCase("es"))).map(m => <button key={m.id} type="button" disabled={busy || settingsDirty} onClick={() => { setSelected(m.id); setError(""); }} className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-elevated)] text-left hover:border-[var(--color-fg-muted)] disabled:opacity-50"><div className="aspect-square bg-[var(--color-bg-subtle)]">{m.media[0] ? <img className="h-full w-full object-contain" src={m.media[0].poster || `${m.media[0].url}?thumb=1`} alt={m.title} referrerPolicy="no-referrer" loading="lazy" /> : <span className="flex h-full items-center justify-center text-sm text-[var(--color-fg-muted)]">Agregar fotos o videos</span>}</div><div className="space-y-2 p-4"><h3 className="text-base font-semibold break-words">{m.title}</h3><p className="text-sm text-[var(--color-fg-muted)]">{m.media.length} archivos · {m.visible ? "Visible" : "Oculto"}</p></div></button>)}</div>}
          {!!state.models.length && !state.models.some(m => `${m.title} ${m.category}`.toLocaleLowerCase("es").includes(query.toLocaleLowerCase("es"))) && <p className="py-8 text-center">No encontramos modelos con ese nombre.</p>}
        </section>
      </>}
    </>}
  </main></>;
}
