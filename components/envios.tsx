"use client";

/* El estado de cuenta con liga, del lado de quien lo manda (11-dic-2026).
 *
 *   · <EnviarConLiga>: congela el estado de cuenta de hoy y da la liga para
 *     copiarla. Va junto a «PDF para mandar» y en el PDF mismo.
 *   · <LigasEnviadas>: Mike, «en dash hay una lista de todos los links enviados
 *     de estado de cuenta abajo del proyecto y cuando doy click sobre uno de
 *     los links enviado me abre la lista de log de ese link y ese pdf».
 *
 * «Quién» es el dispositivo y la ciudad, no el nombre: Mike escogió con
 * botones que al abrirla no se pida nada. Cada dispositivo distinto lleva un
 * número (Dispositivo 1, 2…) para poder seguirlo en la bitácora. */

import { useCallback, useEffect, useState } from "react";
import { IconCopy, IconLink, IconX } from "@tabler/icons-react";
import { crearEnvio, detalleEnvio, enviosDe, ligaDe, revocarEnvio, type Apertura, type Envio, type TipoEnvio } from "@/lib/envios";

const cuando = (iso: string | null) => iso
  ? new Date(iso).toLocaleString("es-MX", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Mexico_City" })
  : "—";
const duracion = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ""}`.trim());

async function copiar(texto: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(texto); return true; } catch { return false; }
}

export function EnviarConLiga({ tipo, id, alCrear }: { tipo: TipoEnvio; id: string; alCrear?: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [correo, setCorreo] = useState("");
  const [creada, setCreada] = useState<Envio | null>(null);
  const [copiada, setCopiada] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState("");

  const cerrar = () => { setAbierto(false); setCreada(null); setNombre(""); setCorreo(""); setError(""); setCopiada(false); };
  const crear = async () => {
    setTrabajando(true); setError("");
    try {
      const e = await crearEnvio(tipo, id, { destinatario_nombre: nombre.trim() || undefined, destinatario_correo: correo.trim() || undefined });
      setCreada(e); alCrear?.();
    } catch (x) { setError(x instanceof Error ? x.message : "No se pudo crear la liga."); }
    finally { setTrabajando(false); }
  };

  return (
    <>
      <button type="button" onClick={() => setAbierto(true)} data-enviar-con-liga
        className="border border-black/10 text-ink-dim rounded-xl px-3 py-2 text-sm inline-flex items-center gap-1.5 bg-white">
        <IconLink size={15} /> Enviar con link
      </button>
      {abierto && (
        <div className="fixed inset-0 z-[90] bg-black/30 flex items-center justify-center p-4 print:hidden" role="dialog" aria-modal="true" aria-label="Enviar con link">
          <div className="bg-white rounded-2xl p-5 w-full max-w-md text-left" data-dialogo-liga>
            <div className="flex items-start justify-between gap-3 mb-3">
              <p className="text-sm font-medium text-ink-dim">Enviar el estado de cuenta con link</p>
              <button type="button" onClick={cerrar} aria-label="Cerrar" className="text-ink-muted"><IconX size={16} /></button>
            </div>
            {!creada ? (
              <form onSubmit={(e) => { e.preventDefault(); void crear(); }} className="grid gap-2">
                <p className="text-xs text-ink-muted mb-1">
                  Los números quedan congelados como están hoy. Cada vez que alguien abra la liga se registra cuándo, desde qué dispositivo y de qué ciudad; también si imprime o guarda el PDF.
                </p>
                <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="A quién se la mandas (opcional)" aria-label="A quién"
                  className="w-full rounded-xl border border-black/10 px-3 py-2 text-sm" />
                <input value={correo} onChange={(e) => setCorreo(e.target.value)} placeholder="Su correo (opcional)" aria-label="Correo" type="email"
                  className="w-full rounded-xl border border-black/10 px-3 py-2 text-sm" />
                {error && <p className="text-xs text-mauve-900">{error}</p>}
                <button type="submit" disabled={trabajando} className="bg-ink text-cream rounded-xl px-3 py-2.5 text-sm font-medium disabled:opacity-50">
                  {trabajando ? "Creando…" : "Crear la liga"}
                </button>
              </form>
            ) : (
              <div className="grid gap-2">
                <p className="text-xs text-ink-muted">Cópiala y mándala por correo o WhatsApp. Una liga por persona te dice quién abrió cuál.</p>
                <input readOnly value={ligaDe(creada.token)} data-liga-creada onFocus={(e) => e.target.select()}
                  className="w-full rounded-xl border border-black/10 px-3 py-2 text-sm bg-cream/40" />
                <div className="flex gap-2">
                  <button type="button" onClick={async () => setCopiada(await copiar(ligaDe(creada.token)))}
                    className="bg-ink text-cream rounded-xl px-3 py-2 text-sm font-medium inline-flex items-center gap-1.5">
                    <IconCopy size={14} /> {copiada ? "Copiada" : "Copiar"}
                  </button>
                  <a href={ligaDe(creada.token)} target="_blank" rel="noreferrer" className="border border-black/10 rounded-xl px-3 py-2 text-sm text-ink-dim">Verla</a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** Qué pasó, en palabras. Las peticiones que acabaron en vista no se
 *  repiten: ya están en su «abrió». */
function queFue(a: Apertura): string | null {
  if (a.tipo_evento === "vista") return a.origen === "pdf" ? "Abrió la liga desde el PDF guardado" : "Abrió la liga";
  if (a.tipo_evento === "imprimio") return "Imprimió o guardó el PDF";
  if (a.tipo_evento === "tiempo") return `La tuvo a la vista ${duracion(a.segundos_visible ?? 0)}`;
  return a.robot ? "Se pidió sin abrirse (casi siempre el antivirus del correo)" : null;
}

function Bitacora({ envio }: { envio: Envio }) {
  const [aperturas, setAperturas] = useState<Apertura[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    detalleEnvio(envio.id).then((d) => setAperturas(d.aperturas)).catch((x) => setError(x instanceof Error ? x.message : "No se pudo leer la bitácora."));
  }, [envio.id]);
  if (error) return <p className="text-xs text-mauve-900 px-4 pb-3">{error}</p>;
  if (!aperturas) return <p className="text-xs text-ink-muted px-4 pb-3">Leyendo la bitácora…</p>;
  // Dispositivo 1, 2, 3… en el orden en que aparecieron.
  const numero = new Map<string, number>();
  for (const a of [...aperturas].reverse()) if (a.tipo_evento !== "peticion" || a.robot) if (!numero.has(a.huella)) numero.set(a.huella, numero.size + 1);
  const filas = aperturas.map((a) => ({ a, que: queFue(a) })).filter((x) => x.que);
  if (!filas.length) return <p className="text-xs text-ink-muted px-4 pb-3" data-bitacora={envio.id}>Nadie la ha abierto todavía.</p>;
  return (
    <ol className="px-4 pb-3 grid gap-1.5" data-bitacora={envio.id}>
      {filas.map(({ a, que }) => (
        <li key={a.id} className="text-xs grid grid-cols-[8.5rem_1fr] gap-2" data-evento={a.tipo_evento}>
          <span className="text-ink-muted tabular-nums">{cuando(a.en)}</span>
          <span className="text-ink-dim">
            {que}
            <span className="text-ink-muted">
              {" · "}Dispositivo {numero.get(a.huella) ?? "?"} ({[a.sistema, a.navegador].filter(Boolean).join(", ")})
              {(a.ciudad || a.pais) && ` · ${[a.ciudad, a.region, a.pais].filter(Boolean).join(", ")}`}
            </span>
            {a.tipo_evento === "vista" && a.huella_nueva && (numero.get(a.huella) ?? 1) > 1 && (
              <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded-full bg-mauve-50 text-mauve-900">dispositivo nuevo</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function LigasEnviadas({ tipo, id, recargar = 0 }: { tipo: TipoEnvio; id: string; recargar?: number }) {
  const [envios, setEnvios] = useState<Envio[] | null>(null);
  const [abierto, setAbierto] = useState("");
  const [porRevocar, setPorRevocar] = useState("");
  const [error, setError] = useState("");
  const cargar = useCallback(async () => {
    try { setEnvios(await enviosDe(tipo, id)); } catch (x) { setError(x instanceof Error ? x.message : "No se pudieron leer las ligas."); setEnvios([]); }
  }, [tipo, id]);
  useEffect(() => { void cargar(); }, [cargar, recargar]);

  return (
    <section className="bg-white border border-black/5 rounded-2xl mt-4 overflow-hidden" data-ligas-enviadas>
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-black/5">
        <p className="text-sm font-medium text-ink-dim">Estados de cuenta enviados con link</p>
        <EnviarConLiga tipo={tipo} id={id} alCrear={() => void cargar()} />
      </div>
      {error && <p className="text-xs text-mauve-900 px-4 py-2">{error}</p>}
      {envios === null ? <p className="text-xs text-ink-muted px-4 py-3">Cargando…</p> : envios.length === 0 ? (
        <p className="text-xs text-ink-muted px-4 py-3">Todavía no se ha mandado ninguna liga.</p>
      ) : (
        <ul className="divide-y divide-black/5">
          {envios.map((e) => (
            <li key={e.id} data-liga-enviada={e.id}>
              <button type="button" onClick={() => setAbierto(abierto === e.id ? "" : e.id)} aria-expanded={abierto === e.id}
                className="w-full text-left px-4 py-3 hover:bg-cream/40 transition grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5">
                <span className="text-sm text-ink-dim min-w-0 truncate">
                  {e.destinatario_nombre || e.destinatario_correo || "Sin destinatario"}
                  {e.revocado_en && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded-full bg-cream text-ink-muted">revocada</span>}
                </span>
                <span className={`text-xs tabular-nums ${e.n_vistas ? "text-mint-900" : "text-ink-muted"}`} data-resumen-liga>
                  {e.n_vistas ? `${e.n_vistas} ${e.n_vistas === 1 ? "vista" : "vistas"} · ${e.dispositivos} ${e.dispositivos === 1 ? "dispositivo" : "dispositivos"}` : "Sin abrir"}
                  {e.impresiones > 0 && ` · ${e.impresiones} PDF`}
                </span>
                <span className="text-[11px] text-ink-muted">Enviada el {cuando(e.creado_en)}{e.ultima_vista ? ` · última vista ${cuando(e.ultima_vista)}` : ""}</span>
                <span className="text-[11px] text-ink-muted text-right truncate">{e.ciudades.join(", ")}</span>
              </button>
              {abierto === e.id && (
                <div className="bg-cream/20">
                  <div className="flex flex-wrap gap-2 px-4 pt-2 pb-2 text-xs">
                    <button type="button" onClick={() => void copiar(ligaDe(e.token))} className="border border-black/10 rounded-lg px-2 py-1 inline-flex items-center gap-1"><IconCopy size={12} /> Copiar liga</button>
                    {!e.revocado_en && (porRevocar === e.id ? (
                      <button type="button" data-confirmar-revocar onClick={async () => { await revocarEnvio(e.id); setPorRevocar(""); await cargar(); }}
                        className="rounded-lg px-2 py-1 text-mauve-900 border border-mauve-900/30">Sí, que ya no abra</button>
                    ) : (
                      <button type="button" onClick={() => setPorRevocar(e.id)} className="border border-black/10 rounded-lg px-2 py-1 text-ink-muted">Revocar</button>
                    ))}
                    {e.segundos > 0 && <span className="text-ink-muted self-center">A la vista en total: {duracion(e.segundos)}</span>}
                  </div>
                  <Bitacora envio={e} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
