"use client";

/* Las cuentas bancarias del proveedor (Mike, 7-dic-2026: «no encuentro la
 * opción para agregar la cuenta bancaria del proveedor. Quiero poder
 * editarla/agregarla/borrarla»). La tabla `proveedor_cuentas` ya existía
 * (API 0023, la usa supply101 para pagarle); aquí se administra. La API
 * revisa la CLABE (18 dígitos y su dígito verificador) y dice por qué no
 * cuadra. */

import { useCallback, useEffect, useState } from "react";
import { IconCheck, IconCopy, IconPencil, IconPlus, IconTrash } from "@tabler/icons-react";
import { pedir } from "@/lib/api/cliente";
import { textoDeCuentaBancaria } from "@/lib/ordenes";
import { org } from "@/lib/fuente";

interface Cuenta { id: string; alias: string; clabe: string; banco: string | null; beneficiario: string | null; notas: string | null }
type Datos = Omit<Cuenta, "id">;
const VACIA: Datos = { alias: "", clabe: "", banco: "", beneficiario: "", notas: "" };
const ruta = (id?: string) => `/orgs/${org()}/proveedor_cuentas${id ? `/${encodeURIComponent(id)}` : ""}`;
const clabeLegible = (c: string) => c.replace(/(\d{3})(\d{3})(\d{11})(\d)/, "$1 $2 $3 $4");
const campo = "w-full rounded-xl border border-black/10 px-3 py-2 text-sm bg-white";

export function CuentasDelProveedor({ proveedorId }: { proveedorId: string }) {
  const [cuentas, setCuentas] = useState<Cuenta[] | null>(null);
  const [editando, setEditando] = useState<string | null>(null); // id, o "nueva"
  const [porBorrar, setPorBorrar] = useState("");
  const [copiada, setCopiada] = useState(""); // id de la última copiada
  const [aviso, setAviso] = useState("");

  const cargar = useCallback(async () => {
    try {
      const r = await pedir<{ filas?: Cuenta[] } | Cuenta[]>(`${ruta()}?proveedor_id=${encodeURIComponent(proveedorId)}`);
      setCuentas(Array.isArray(r) ? r : r.filas ?? []);
    } catch (e) { setAviso(e instanceof Error ? e.message : "No se pudieron leer las cuentas"); setCuentas([]); }
  }, [proveedorId]);
  useEffect(() => { void cargar(); }, [cargar]);

  const guardar = async (id: string, d: Datos) => {
    setAviso("");
    try {
      const body = { ...d, alias: d.alias.trim(), clabe: d.clabe.replace(/[\s-]/g, "") };
      if (id === "nueva") await pedir(ruta(), { method: "POST", body: { ...body, proveedor_id: proveedorId } });
      else await pedir(ruta(id), { method: "PATCH", body });
      setEditando(null);
      await cargar();
    } catch (e) { setAviso(e instanceof Error ? e.message : "No se pudo guardar"); }
  };
  const borrar = async (id: string) => {
    setAviso(""); setPorBorrar("");
    try { await pedir(ruta(id), { method: "DELETE" }); await cargar(); }
    catch (e) { setAviso(e instanceof Error ? e.message : "No se pudo borrar"); }
  };
  /* Copiar beneficiario, banco y CLABE para pegarlos al pagar (Mike,
   * 16-dic-2026). Si el navegador no deja, los datos están a la vista. */
  const copiar = async (c: Cuenta) => {
    setAviso("");
    try { await navigator.clipboard.writeText(textoDeCuentaBancaria(c)); setCopiada(c.id); setTimeout(() => setCopiada(""), 1500); }
    catch { setAviso("El navegador no dejó copiar; los datos están a la vista."); }
  };

  return (
    <section className="bg-white border border-black/5 rounded-2xl p-4 mb-4" data-cuentas-bancarias>
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm font-medium text-ink-dim">Cuentas bancarias</p>
        {editando !== "nueva" && (
          <button type="button" onClick={() => { setEditando("nueva"); setAviso(""); }} data-agregar-cuenta-bancaria
            className="text-xs bg-white border border-black/10 rounded-xl px-3 py-1.5 hover:border-black/20 transition flex items-center gap-1">
            <IconPlus size={13} /> Cuenta bancaria
          </button>
        )}
      </div>
      {aviso && <p className="text-xs text-mauve-900 mb-2">{aviso}</p>}
      {cuentas === null ? <p className="text-xs text-ink-muted">Cargando…</p> : (
        <div className="divide-y divide-black/5">
          {cuentas.length === 0 && editando !== "nueva" && <p className="text-xs text-ink-muted py-1">Sin cuentas bancarias todavía.</p>}
          {cuentas.map((c) => editando === c.id ? (
            <Forma key={c.id} inicial={c} onGuardar={(d) => guardar(c.id, d)} onCancelar={() => setEditando(null)} />
          ) : (
            <div key={c.id} className="py-2 flex items-start justify-between gap-3" data-cuenta-bancaria={c.id}>
              <div className="min-w-0 text-xs">
                <p className="font-medium text-ink-dim">{c.alias}{c.banco ? ` · ${c.banco}` : ""}</p>
                <p className="tabular-nums text-ink select-all">{clabeLegible(c.clabe)}</p>
                {(c.beneficiario || c.notas) && <p className="text-ink-muted">{[c.beneficiario, c.notas].filter(Boolean).join(" · ")}</p>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {porBorrar === c.id ? (
                  <>
                    <button type="button" onClick={() => void borrar(c.id)} data-confirmar-borrar-cuenta className="text-[11px] font-medium text-mauve-900 hover:underline">Borrar</button>
                    <button type="button" onClick={() => setPorBorrar("")} className="text-[11px] text-ink-muted hover:underline">No</button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => void copiar(c)} data-copiar-cuenta title="Copiar beneficiario, banco y CLABE"
                      className={`inline-flex items-center gap-1 text-[11px] ${copiada === c.id ? "text-mint-900" : "text-ink-muted hover:text-ink"}`}>
                      {copiada === c.id ? <IconCheck size={14} /> : <IconCopy size={14} />} {copiada === c.id ? "Copiada" : "Copiar"}
                    </button>
                    <button type="button" onClick={() => { setEditando(c.id); setAviso(""); }} title="Editar esta cuenta" className="text-ink-muted hover:text-ink"><IconPencil size={14} /></button>
                    <button type="button" onClick={() => setPorBorrar(c.id)} title="Borrar esta cuenta" className="text-ink-muted hover:text-mauve-900"><IconTrash size={14} /></button>
                  </>
                )}
              </div>
            </div>
          ))}
          {editando === "nueva" && <Forma inicial={VACIA} onGuardar={(d) => guardar("nueva", d)} onCancelar={() => setEditando(null)} />}
        </div>
      )}
    </section>
  );
}

function Forma({ inicial, onGuardar, onCancelar }: { inicial: Datos; onGuardar: (d: Datos) => Promise<void>; onCancelar: () => void }) {
  const [d, setD] = useState<Datos>({ ...VACIA, ...inicial, banco: inicial.banco ?? "", beneficiario: inicial.beneficiario ?? "", notas: inicial.notas ?? "" });
  const [guardando, setGuardando] = useState(false);
  const pon = (k: keyof Datos) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value });
  return (
    <form className="py-2 grid grid-cols-1 sm:grid-cols-2 gap-2" data-forma-cuenta-bancaria
      onSubmit={async (e) => { e.preventDefault(); setGuardando(true); await onGuardar(d); setGuardando(false); }}>
      <input value={d.alias} onChange={pon("alias")} placeholder="Alias (Principal, Dólares…)" aria-label="Alias" maxLength={60} required className={campo} />
      <input value={d.clabe} onChange={pon("clabe")} placeholder="CLABE (18 dígitos)" aria-label="CLABE" inputMode="numeric" required className={campo} />
      <input value={d.banco ?? ""} onChange={pon("banco")} placeholder="Banco" aria-label="Banco" className={campo} />
      <input value={d.beneficiario ?? ""} onChange={pon("beneficiario")} placeholder="Beneficiario" aria-label="Beneficiario" className={campo} />
      <input value={d.notas ?? ""} onChange={pon("notas")} placeholder="Notas" aria-label="Notas" className={`${campo} sm:col-span-2`} />
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" disabled={guardando} className="text-xs bg-ink text-cream rounded-xl px-3 py-1.5 disabled:opacity-50">{guardando ? "Guardando…" : "Guardar cuenta"}</button>
        <button type="button" onClick={onCancelar} className="text-xs text-ink-muted hover:underline">Cancelar</button>
      </div>
    </form>
  );
}
