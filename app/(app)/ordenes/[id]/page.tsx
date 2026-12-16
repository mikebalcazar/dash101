"use client";

/* Una orden, con toda su historia.
 *
 * La misma pantalla la abren dos personas distintas y ven cosas distintas:
 * quien la pidió puede corregirla si se la devolvieron; quien paga tiene los
 * tres botones. Quién es quién lo decide el servidor —esta pantalla sólo
 * pregunta si el buzón le contesta—, porque esto mueve dinero de verdad y un
 * botón escondido no es un permiso.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { useEmpresa } from "@/lib/empresa-context";
import { listCuentas } from "@/lib/cuentas";
import { ErrorApi } from "@/lib/api/cliente";
import {
  corregirOrden, desglosar, devolverOrden, getBuzon, pagarOrden, rechazarOrden,
  subirArchivo, urlArchivo, verOrden,
  type ArchivoOrden, type EventoOrden, type Orden,
} from "@/lib/ordenes";
import { formatMontoExact } from "@/lib/format";
import { SoltarArchivo } from "@/components/soltar-archivo";
import { AQuien, BOTON, CAJA, CAJA_NUM, Dinero, ETIQUETA, Estado, Tipo, Vence } from "@/components/ordenes-ui";
import type { Cuenta } from "@/types/schema";
import { IconArrowLeft, IconCheck, IconCopy, IconFileText } from "@tabler/icons-react";
import { clabeLegible, textoDeCuentaBancaria, type ProveedorDePago, type ReembolsoA } from "@/lib/ordenes";

const QUE: Record<EventoOrden["que"], string> = {
  creada: "La pidió",
  devuelta: "La devolvió para corregir",
  corregida: "La corrigió y la volvió a mandar",
  pagada: "La pagó",
  rechazada: "La rechazó",
  contador: "Cambió quién puede pagar",
  nominas: "Cambió quién puede ver la raya",
  cancelada: "La canceló",
};

export default function OrdenPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const params = useSearchParams();
  const { user } = useAuth();
  const { empresa } = useEmpresa();

  const [orden, setOrden] = useState<Orden | null>(null);
  const [eventos, setEventos] = useState<EventoOrden[]>([]);
  const [archivos, setArchivos] = useState<ArchivoOrden[]>([]);
  const [proveedor, setProveedor] = useState<ProveedorDePago | null>(null);
  const [reembolsoA, setReembolsoA] = useState<ReembolsoA | null>(null);
  const [puedoPagar, setPuedoPagar] = useState(false);
  const [cuentas, setCuentas] = useState<Cuenta[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState(params.get("aviso") ?? "");

  // lo que se está haciendo
  const [accion, setAccion] = useState<"" | "pagar" | "devolver" | "rechazar" | "corregir">("");
  const [cuentaId, setCuentaId] = useState("");
  const [comprobante, setComprobante] = useState<File | null>(null);
  const [nota, setNota] = useState("");
  const [montoNuevo, setMontoNuevo] = useState("");
  const [conceptoNuevo, setConceptoNuevo] = useState("");
  const [trabajando, setTrabajando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError("");
    try {
      const r = await verOrden(id);
      setOrden(r.orden);
      setEventos(r.eventos);
      setArchivos(r.archivos);
      setProveedor(r.proveedor);
      setReembolsoA(r.reembolso_a);
      setMontoNuevo(String(r.orden.monto));
      setConceptoNuevo(r.orden.concepto);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setCargando(false);
    }
    try {
      await getBuzon();
      setPuedoPagar(true);
    } catch (e) {
      if (!(e instanceof ErrorApi && e.error === "sin_permiso")) throw e;
      setPuedoPagar(false);
    }
  }, [id]);

  useEffect(() => { void cargar(); }, [cargar]);

  useEffect(() => {
    if (!puedoPagar || !empresa?.id) return;
    void (async () => {
      try { setCuentas(await listCuentas()); } catch { setCuentas([]); }
    })();
  }, [puedoPagar, empresa]);

  const mia = !!orden && !!user && orden.solicitante_usuario_id === user.uid;
  const enBuzon = orden?.estado === "en_buzon";
  const desglosePropuesto = useMemo(() => desglosar(montoNuevo || 0), [montoNuevo]);

  const correr = async (fn: () => Promise<unknown>, despues?: string) => {
    setError("");
    setTrabajando(true);
    try {
      await fn();
      setAccion("");
      setNota("");
      setComprobante(null);
      if (despues) setAviso(despues);
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setTrabajando(false);
    }
  };

  const pagar = () => correr(async () => {
    const r = await pagarOrden(id, { cuenta_id: cuentaId });
    if (comprobante) await subirArchivo("movimientos", r.movimiento.id, comprobante);
    setAviso(
      r.correo.enviado
        ? `Pagada. Se le avisó por correo a ${r.correo.para}.`
        : `Pagada. El correo no salió (${r.correo.motivo ?? "fuera de producción"}), que es lo normal fuera de producción.`,
    );
  });

  if (cargando) return <div className="text-sm text-ink-muted">Cargando…</div>;
  if (!orden) {
    return (
      <div className="bg-white border border-black/5 rounded-2xl p-10 text-center">
        <p className="text-sm font-medium text-ink-dim mb-1">No se encontró esta orden</p>
        {error && <p className="text-xs text-ink-muted">{error}</p>}
      </div>
    );
  }

  return (
    <div className="max-w-xl">
      <button
        onClick={() => router.back()}
        className="flex items-center gap-1 text-xs text-ink-muted hover:text-ink-dim mb-3 transition"
      >
        <IconArrowLeft size={14} /> Volver
      </button>

      {aviso && (
        <div className="bg-mint-50 text-mint-900 text-xs px-3 py-2 rounded-xl mb-4">{aviso}</div>
      )}
      {error && (
        <div className="bg-mauve-50 text-mauve-900 text-xs px-3 py-2 rounded-xl mb-4">{error}</div>
      )}

      <div className="bg-white border border-black/5 rounded-2xl p-4 mb-4">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <h2 className="text-lg font-medium text-ink-dim">{orden.concepto}</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              {orden.folio} · <AQuien orden={orden} />
            </p>
            <p className="text-xs mt-0.5"><Vence orden={orden} /></p>
          </div>
          <Dinero orden={orden} />
        </div>

        <div className="mt-3 flex items-center gap-2 flex-wrap">
          <Estado orden={orden} />
          <Tipo orden={orden} />
          {orden.urgente && (
            <span className="inline-block rounded-lg px-2 py-0.5 text-[11px] font-medium bg-mauve-50 text-mauve-900">
              Urgente
            </span>
          )}
          <span className="text-[11px] text-ink-muted">
            {orden.tipo === "reembolso" ? "Lo pidió" : "La pidió"} {orden.solicitante_nombre || orden.solicitante_correo || "alguien"}
            {orden.tipo === "reembolso" && orden.proveedor_nombre && <> · compró en {orden.proveedor_nombre}</>}
          </span>
        </div>

        {/* 20-nov-2026 · de qué proyecto es (Mike: «no hay un lugar donde diga
            de qué proyecto es»). Con liga al proyecto, que es a donde uno va
            cuando quiere saber si ese gasto le toca. */}
        {(orden.proyecto_nombre || !orden.proyecto_id) && (
          <p className="mt-2 text-xs text-ink-muted" data-proyecto-de-la-orden>
            {orden.tipo === "reembolso" ? "De qué proyecto fue: " : "Para qué proyecto: "}
            {orden.proyecto_nombre && orden.proyecto_id
              ? <Link href={`/proyectos/${orden.proyecto_id}`} className="text-marca hover:underline font-medium">{orden.proyecto_nombre}</Link>
              : <span className="text-ink-dim font-medium">Gasto general, no es de un proyecto</span>}
          </p>
        )}

        {orden.estado === "cancelada" && (
          <p className="mt-3 text-xs text-ink-muted border border-black/10 rounded-xl px-3 py-2" data-cancelada>
            {orden.tipo === "reembolso" ? "Lo canceló" : "La canceló"} quien {orden.tipo === "reembolso" ? "lo" : "la"} pidió
            {orden.actualizado_at ? ` el ${orden.actualizado_at.slice(0, 10)}` : ""}. Ya no se va a pagar.
          </p>
        )}

        {orden.nota_contador && (
          <p className="mt-3 text-xs text-ink-dim bg-cream rounded-xl px-3 py-2">
            <span className="text-ink-muted">Nota de quien paga: </span>«{orden.nota_contador}»
          </p>
        )}
      </div>

      {/* Mike, 5-oct-2026: «ahí mismo en la orden aparezcan los datos
          bancarios o de pago del proveedor para hacer ese pago». Un reembolso
          no: ése se le regresa a quien puso el dinero, a SU cuenta (0.92.0,
          Mike, 10-oct: nunca a un proveedor ni a un tercero), y esa cuenta
          se enseña aquí para copiarla al banco. */}
      {/* Una cancelada (0.86.0) ya no se paga: ni datos para pagarle. Los
          botones de pagar, devolver y rechazar sólo salen en el buzón. */}
      {orden.tipo === "compra" && orden.estado !== "cancelada" && <ParaPagarle orden={orden} proveedor={proveedor} />}
      {orden.tipo === "reembolso" && orden.estado !== "cancelada" && <ParaReembolsarle orden={orden} a={reembolsoA} />}

      {archivos.length > 0 && (
        <div className="bg-white border border-black/5 rounded-2xl p-4 mb-4">
          <h3 className="text-xs font-medium text-ink-muted uppercase tracking-wide mb-2">
            {orden.tipo === "reembolso" ? "Ticket y comprobantes" : "Cotización y comprobantes"}
          </h3>
          <div className="space-y-2">
            {archivos.map((a) => (
              <a
                key={a.id} href={urlArchivo(a.id)} target="_blank" rel="noreferrer"
                className="block"
              >
                {a.mime?.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={urlArchivo(a.id)} alt={a.nombre}
                    className="w-full rounded-xl border border-black/5"
                  />
                ) : (
                  <span className="flex items-center gap-2 text-sm text-ink-dim hover:underline">
                    <IconFileText size={16} /> {a.nombre}
                  </span>
                )}
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Quien paga: los tres botones */}
      {puedoPagar && enBuzon && (
        <div className="bg-white border border-black/5 rounded-2xl p-4 mb-4">
          {accion === "" && (
            <div className="grid grid-cols-3 gap-2">
              <button className={BOTON} onClick={() => setAccion("pagar")}>Pagar</button>
              <button
                className="bg-cream hover:bg-black/5 text-ink-dim rounded-xl px-4 py-2.5 text-sm font-medium transition"
                onClick={() => setAccion("devolver")}
              >
                Devolver
              </button>
              <button
                className="bg-cream hover:bg-black/5 text-ink-dim rounded-xl px-4 py-2.5 text-sm font-medium transition"
                onClick={() => setAccion("rechazar")}
              >
                Rechazar
              </button>
            </div>
          )}

          {accion === "pagar" && (
            <div className="space-y-3">
              <div>
                <label className={ETIQUETA} htmlFor="cuenta">De qué cuenta sale</label>
                <select id="cuenta" className={CAJA} value={cuentaId} onChange={(e) => setCuentaId(e.target.value)}>
                  <option value="">Escoge la cuenta</option>
                  {cuentas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} · {formatMontoExact(c.saldo_actual ?? 0, c.moneda)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                {/* El mismo control de siempre: arrastrar, pegar o escoger,
                    y ver el comprobante antes de pagar. */}
                <SoltarArchivo
                  id="comprobante"
                  etiqueta="Comprobante del pago"
                  acepta="image/*,application/pdf"
                  archivo={comprobante}
                  alEscoger={setComprobante}
                  ayuda="Foto o PDF (opcional)"
                />
              </div>
              <p className="text-[11px] text-ink-muted">
                {orden.tipo === "reembolso"
                  ? <>Al pagar se registra el egreso por {formatMontoExact(orden.monto, orden.moneda)} como reembolso a {orden.solicitante_nombre || orden.solicitante_correo || "quien lo pidió"}, y se le avisa por correo. No hay que capturar el movimiento aparte.</>
                  : <>Al pagar se registra el egreso por {formatMontoExact(orden.monto, orden.moneda)} y se le avisa por correo a quien la pidió. No hay que capturar el movimiento aparte.</>}
              </p>
              <div className="flex gap-2">
                <button className={`${BOTON} flex-1`} disabled={!cuentaId || trabajando} onClick={() => void pagar()}>
                  {trabajando ? "Pagando…" : "Registrar el pago"}
                </button>
                <button className="text-sm text-ink-muted px-3" onClick={() => setAccion("")}>Cancelar</button>
              </div>
            </div>
          )}

          {(accion === "devolver" || accion === "rechazar") && (
            <div className="space-y-3">
              <div>
                <label className={ETIQUETA} htmlFor="nota">
                  {accion === "devolver" ? "Qué hay que corregir" : "Por qué se rechaza"}
                </label>
                <textarea
                  id="nota" className={CAJA} rows={3} value={nota} onChange={(e) => setNota(e.target.value)}
                  placeholder={accion === "devolver" ? "Falta la cotización firmada" : "Ya se compró por otro lado"}
                />
                <p className="text-[11px] text-ink-muted mt-1">
                  Es obligatorio: una orden que vuelve sin decir por qué se vuelve a mandar igual.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  className={`${BOTON} flex-1`} disabled={!nota.trim() || trabajando}
                  onClick={() => void correr(
                    () => (accion === "devolver" ? devolverOrden(id, nota) : rechazarOrden(id, nota)),
                    accion === "devolver" ? "Devuelta para corregir." : "Rechazada.",
                  )}
                >
                  {trabajando ? "Guardando…" : accion === "devolver" ? "Devolver" : "Rechazar"}
                </button>
                <button className="text-sm text-ink-muted px-3" onClick={() => setAccion("")}>Cancelar</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quien la pidió: corregirla si se la devolvieron */}
      {mia && orden.estado === "devuelta" && (
        <div className="bg-white border border-black/5 rounded-2xl p-4 mb-4">
          {accion !== "corregir" ? (
            <button className={`${BOTON} w-full`} onClick={() => setAccion("corregir")}>
              Corregirla y volver a mandarla
            </button>
          ) : (
            <div className="space-y-3">
              <p className="text-[11px] text-ink-muted">
                Conserva el mismo folio y toda su historia: una orden corregida no es otra orden.
              </p>
              <div>
                <label className={ETIQUETA} htmlFor="concepto2">{orden.tipo === "reembolso" ? "Qué compraste" : "Qué se compra"}</label>
                <input
                  id="concepto2" className={CAJA} value={conceptoNuevo}
                  onChange={(e) => setConceptoNuevo(e.target.value)}
                />
              </div>
              <div>
                <label className={ETIQUETA} htmlFor="monto2">Cuánto es (total)</label>
                <input
                  id="monto2" className={CAJA_NUM} inputMode="decimal" value={montoNuevo}
                  onChange={(e) => setMontoNuevo(e.target.value)}
                />
                {orden.con_factura && (
                  <p className="text-[11px] text-ink-muted mt-1 tabular-nums">
                    Queda como {formatMontoExact(desglosePropuesto.subtotal)} + IVA{" "}
                    {formatMontoExact(desglosePropuesto.iva)}.
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  className={`${BOTON} flex-1`} disabled={trabajando || !conceptoNuevo.trim()}
                  onClick={() => void correr(
                    () => corregirOrden(id, { concepto: conceptoNuevo.trim(), monto: montoNuevo }),
                    "Corregida. Volvió al buzón con el mismo folio.",
                  )}
                >
                  {trabajando ? "Mandando…" : "Volver a mandarla"}
                </button>
                <button className="text-sm text-ink-muted px-3" onClick={() => setAccion("")}>Cancelar</button>
              </div>
            </div>
          )}
        </div>
      )}

      {orden.movimiento_id && (
        <div className="bg-white border border-black/5 rounded-2xl px-4 py-3 mb-4">
          <Link href="/movimientos" className="text-sm text-ink-dim hover:underline">
            El egreso quedó registrado en movimientos
          </Link>
        </div>
      )}

      <div className="bg-white border border-black/5 rounded-2xl p-4">
        <h3 className="text-xs font-medium text-ink-muted uppercase tracking-wide mb-2">Su historia</h3>
        <ol className="space-y-2">
          {eventos.map((e) => (
            <li key={e.id} className="text-xs">
              <span className="text-ink-dim font-medium">{QUE[e.que] ?? e.que}</span>
              <span className="text-ink-muted"> · {e.quien_nombre || "alguien"} · {e.ts.slice(0, 16).replace("T", " ")}</span>
              {e.nota && <p className="text-ink-muted">«{e.nota}»</p>}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}


/* ─────────────── para pagarle ───────────────
 * La ficha de pago del proveedor, tal como la manda la API con la orden
 * (contrato 0.67.0): sus cuentas con alias, CLABE legible y a nombre de
 * quién, cada una con «Copiar» para pegarla en el banco sin teclearla. Si la
 * orden trae el proveedor escrito a mano no hay cuenta de dónde: se dice. */
function ParaPagarle({ orden, proveedor }: { orden: Orden; proveedor: ProveedorDePago | null }) {
  return (
    <div className="bg-white border border-black/5 rounded-2xl p-4 mb-4" data-para-pagarle>
      <h3 className="text-xs font-medium text-ink-muted uppercase tracking-wide mb-2">Para pagarle</h3>
      {!proveedor ? (
        <p className="text-xs text-ink-muted">
          {orden.proveedor_nombre
            ? <>«{orden.proveedor_nombre}» no está dado de alta en Proveedores, así que aquí no hay cuenta a la cual pagarle.</>
            : <>La orden no dice a quién se le compra.</>}
        </p>
      ) : (
        <>
          <p className="text-sm text-ink-dim">
            {proveedor.nombre}
            {proveedor.rfc && <span className="text-ink-muted"> · RFC {proveedor.rfc}</span>}
          </p>
          {proveedor.terminos_pago && (
            <p className="text-xs text-ink-muted mt-0.5">Términos: {proveedor.terminos_pago}</p>
          )}
          {proveedor.cuentas.length === 0 ? (
            <p className="text-xs text-ink-muted mt-2">Este proveedor no tiene cuenta registrada. Se le agrega en Proveedores.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {proveedor.cuentas.map((c) => (
                <li key={c.id} className="bg-cream rounded-xl px-3 py-2" data-cuenta={c.clabe}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink-dim">
                      {c.alias}
                      {c.banco && <span className="text-ink-muted font-normal"> · {c.banco}</span>}
                    </span>
                    <Copiar texto={textoDeCuentaBancaria(c)} />
                  </div>
                  <p className="font-mono text-sm tracking-wider text-ink-dim mt-0.5">{clabeLegible(c.clabe)}</p>
                  {c.beneficiario && <p className="text-xs text-ink-muted">A nombre de {c.beneficiario}</p>}
                  {c.notas && <p className="text-xs text-ink-muted">{c.notas}</p>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/* ─────────────── para reembolsarle ───────────────
 * A quién y a qué cuenta se le regresa el dinero de un reembolso, tal como
 * la API lo manda con la orden (contrato 0.92.0): la cuenta que quien pidió
 * dio en supply101, copiada en la orden al pedirla. CLABE legible y
 * «Copiar», para pegarla en el banco sin teclearla. Un reembolso pedido
 * antes de que se exigiera la cuenta no la trae: se dice, en vez de
 * inventar una. */
function ParaReembolsarle({ orden, a }: { orden: Orden; a: ReembolsoA | null }) {
  const nombre = a?.nombre || orden.solicitante_nombre || orden.solicitante_correo || "quien lo pidió";
  return (
    <div className="bg-white border border-black/5 rounded-2xl p-4 mb-4" data-para-reembolsarle>
      <h3 className="text-xs font-medium text-ink-muted uppercase tracking-wide mb-2">Para reembolsarle</h3>
      <p className="text-sm text-ink-dim">
        {nombre}
        {a?.correo && <span className="text-ink-muted"> · {a.correo}</span>}
      </p>
      {!a?.clabe ? (
        <p className="text-xs text-ink-muted mt-2">
          Este reembolso no trae cuenta y {nombre} no tiene CLABE en su expediente de roster: pregúntale a qué CLABE se lo pagas, o pídele que la capture en roster.
        </p>
      ) : (
        <ul className="mt-2 space-y-2">
          <li className="bg-cream rounded-xl px-3 py-2" data-cuenta={a.clabe}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-dim">
                {a.banco || "Cuenta"}
              </span>
              <Copiar texto={textoDeCuentaBancaria({ beneficiario: a.beneficiario, banco: a.banco, clabe: a.clabe! })} />
            </div>
            <p className="font-mono text-sm tracking-wider text-ink-dim mt-0.5">{clabeLegible(a.clabe)}</p>
            {a.beneficiario && <p className="text-xs text-ink-muted">A nombre de {a.beneficiario}</p>}
            {/* 0.98.0 · Mike, 14-oct: la cuenta del trabajador sale de roster. */}
            {a.origen === "roster" && <p className="text-[11px] text-ink-muted mt-0.5" data-cuenta-de-roster>De su expediente en roster.</p>}
            {/* 0.99.0 · Mike, 14-oct: firma de que son sus datos; la carátula queda pendiente. */}
            {a.firmada !== undefined && (
              <p className="text-[11px] text-ink-muted mt-0.5" data-expediente-bancario>
                {a.firmada ? "Datos bancarios firmados" : "Sin firma de sus datos bancarios"}
                {" · "}
                {a.caratula ? "carátula en roster" : <span className="text-amber-700">carátula pendiente en roster</span>}
              </p>
            )}
          </li>
        </ul>
      )}
    </div>
  );
}

function Copiar({ texto }: { texto: string }) {
  const [listo, setListo] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setListo(true);
      setTimeout(() => setListo(false), 1500);
    } catch { /* sin portapapeles: los datos están a la vista para copiarlos a mano */ }
  };
  return (
    <button
      type="button" onClick={() => void copiar()}
      className="inline-flex items-center gap-1 text-[11px] text-ink-muted hover:text-ink-dim transition"
      aria-label="Copiar los datos de la cuenta"
    >
      {listo ? <IconCheck size={14} /> : <IconCopy size={14} />} {listo ? "Copiada" : "Copiar"}
    </button>
  );
}
