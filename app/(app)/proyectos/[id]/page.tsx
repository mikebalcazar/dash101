"use client";

import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { getProyecto, updateProyecto, deleteProyecto } from "@/lib/proyectos";
import { listProveedores } from "@/lib/proveedores";
import type {
  Proyecto,
  Proveedor,
  EstadoProyecto,
  PartidaProyecto,
} from "@/types/schema";
import { ESTADO_PROYECTO_LABELS } from "@/types/schema";
import { formatMonto, formatMontoExact } from "@/lib/format";
import { Timestamp } from "firebase/firestore";
import { IconArrowLeft, IconTrash, IconPlus, IconEdit, IconFileText } from "@tabler/icons-react";
import { formatDateShort } from "@/lib/format";
import { LigaDeLaObra } from "@/components/obra-del-proyecto";
import { FusionarProyecto } from "@/components/fusionar-proyecto";
import { PlanDePagos } from "@/components/plan-de-pagos";
import { ConceptosDeCobro } from "@/components/conceptos-de-cobro";
import { LigasEnviadas } from "@/components/envios";
import { aDia, delDia } from "@/lib/api/adaptar";

const ESTADO_STYLE: Record<string, string> = {
  planeando: "bg-cream text-ink-muted",
  activo: "bg-mint-50 text-mint-900",
  pausado: "bg-sky-50 text-sky-900",
  finiquito: "bg-cream text-ink-muted",
  cerrado: "bg-mauve-50 text-mauve-900",
};

const PARTIDA_ESTADO_STYLE: Record<string, string> = {
  pendiente: "bg-cream text-ink-muted",
  parcial: "bg-sky-50 text-sky-900",
  pagado: "bg-mint-50 text-mint-900",
};

interface PartidaForm {
  proveedor_id: string;
  proveedor_nombre: string;
  concepto: string;
  monto_acordado: string;
}

export default function ProyectoDetallePage() {
  const router = useRouter();
  const params = useParams();
  const id = params?.id as string;

  const [proyecto, setProyecto] = useState<Proyecto | null>(null);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [editMode, setEditMode] = useState<"no" | "proyecto">("no");

  const [nombre, setNombre] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [precioVenta, setPrecioVenta] = useState("0");
  const [estado, setEstado] = useState<EstadoProyecto>("planeando");
  const [fechaInicio, setFechaInicio] = useState("");
  /* Contrato 0.39.0: cómo lleva el IVA esta obra en su estado de cuenta.
   * Mike lo escogió con botones el 21-sep —«que lo diga cada proyecto»— y
   * arranca en «+ IVA», que es como se venían leyendo todas las cifras. */
  const [ivaIncluido, setIvaIncluido] = useState(false);
  const [partidasEdit, setPartidasEdit] = useState<PartidaForm[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadProyecto = () => {
    return getProyecto(id).then((p) => {
      if (!p) {
        setError("Proyecto no encontrado");
        return;
      }
      setProyecto(p);
      setNombre(p.nombre);
      setDescripcion(p.descripcion ?? "");
      setPrecioVenta(String(p.precio_venta));
      setEstado(p.estado);
      setIvaIncluido(Boolean(p.iva_incluido));
      const fi = p.fecha_inicio as Timestamp | undefined;
      if (fi && typeof fi.toDate === "function") {
        setFechaInicio(aDia(fi.toDate()));
      }
      setPartidasEdit(
        (p.partidas ?? []).filter((pt) => !pt.tarea_id).map((pt) => ({
          proveedor_id: pt.proveedor_id,
          proveedor_nombre: pt.proveedor_nombre,
          concepto: pt.concepto ?? "",
          monto_acordado: String(pt.monto_acordado),
        }))
      );
    });
  };

  useEffect(() => {
    if (!id) return;
    Promise.all([loadProyecto(), listProveedores().then(setProveedores)])
      .catch((e) => setError(e instanceof Error ? e.message : "Error"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      // Validar partidas
      const partidasValidas = partidasEdit.filter(
        (p) => p.proveedor_id && parseFloat(p.monto_acordado) > 0
      );
      for (const p of partidasEdit) {
        if (p.proveedor_id && !parseFloat(p.monto_acordado)) {
          setError("Todas las partidas necesitan monto");
          setSaving(false);
          return;
        }
      }

      /* 18-nov-2026 · Los ítems ya no se editan aquí ni se mandan: el
       * proyecto sólo lleva sus conceptos de cobro (Mike: «Sólo existirán
       * los conceptos que se importen desde quote … y los que se agreguen
       * manualmente en la tabla de dash»). Sin `items`, guardar no los toca. */

      await updateProyecto(id, {
        nombre: nombre.trim(),
        descripcion: descripcion.trim() || "",
        estado,
        iva_incluido: ivaIncluido,
        fecha_inicio: fechaInicio ? delDia(fechaInicio) : undefined,
        partidas: partidasValidas.map((p) => ({
          proveedor_id: p.proveedor_id,
          proveedor_nombre: p.proveedor_nombre,
          concepto: p.concepto.trim() || undefined,
          monto_acordado: parseFloat(p.monto_acordado),
        })),
      });
      await loadProyecto();
      setEditMode("no");
      setNotice("Cambios guardados");
      setTimeout(() => setNotice(""), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setError("");
    setDeleting(true);
    try {
      await deleteProyecto(id);
      router.push("/proyectos");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al eliminar");
      setDeleting(false);
    }
  };

  if (loading) return <div className="text-sm text-ink-muted">Cargando…</div>;
  if (!proyecto)
    return (
      <div>
        <Link href="/proyectos" className="text-xs text-ink-muted hover:text-ink-dim">
          ← Volver
        </Link>
        <p className="mt-4 text-sm text-mauve-900 bg-mauve-50 px-3 py-2 rounded-xl">
          {error || "Proyecto no encontrado"}
        </p>
      </div>
    );

  const p = proyecto;
  /* 0.107.0 · El proyecto se lee SIN IVA (Mike, 18-nov-2026: «En los estados
   * de cuenta de los proyectos, siempre haz las cuentas sin IVA y desglosa
   * por aparte el IVA que se haya pagado o cobrado»). Hasta aquí se dividía
   * lo cobrado CON IVA entre el precio sin IVA: HOLCIM decía 80 % cobrado y
   * eran 70 %. El capital disponible de arriba sí es lo del banco. */
  const cobradoSinIva = p.cobrado_sin_iva ?? p.cobrado;
  const pagadoSinIva = p.pagado_sin_iva ?? p.pagado;
  const pctCobrado = p.precio_venta > 0 ? (cobradoSinIva / p.precio_venta) * 100 : 0;
  const pctPagado = p.compromiso_total > 0 ? (pagadoSinIva / p.compromiso_total) * 100 : 0;
  const porCobrar = p.precio_venta - cobradoSinIva;
  const porPagar = p.compromiso_total - pagadoSinIva;
  /* 0.105.0 · sin conceptos de cobro el precio está POR CARGAR: no vale $0,
   * no se sabe todavía. No hay porcentaje cobrado, ni pendiente, ni margen. */
  const porCargar = Boolean(p.precio_por_cargar);
  /* Lo que se les debe a contratistas y proveedores en esta obra: lo
   * acordado menos lo pagado de cada compromiso, sólo lo que falta. */
  const pendientePorPartida = (pt: PartidaProyecto) => Math.max(0, Math.round((pt.monto_acordado - pt.monto_pagado) * 100) / 100);
  const debidoAContratistas = p.partidas.reduce((t, pt) => t + pendientePorPartida(pt), 0);

  return (
    <div className="max-w-3xl">
      <Link
        href="/proyectos"
        className="text-xs text-ink-muted inline-flex items-center gap-1 mb-4 hover:text-ink-dim transition"
      >
        <IconArrowLeft size={13} />
        Volver a proyectos
      </Link>

      {/* «Cambios guardados» se pinta AQUÍ, en la vista.
        *
        * Vivía dentro del formulario de edición, y al guardar el orden es
        * `setEditMode("no")` y luego `setNotice(...)`: el formulario ya se
        * había desmontado, así que el aviso no aparecía nunca. Nadie lo
        * reportó porque no molesta —no se ve una confirmación que no
        * existe—, pero quien guarda merece saber que se guardó. Lo cachó la
        * prueba de navegador del 20-sep, que lo esperaba. */}
      {editMode === "no" && notice && (
        <p className="text-xs text-mint-900 bg-mint-50 px-3 py-2 rounded-xl mb-4">{notice}</p>
      )}

      {editMode === "no" ? (
        <>
          {/* Header */}
          <div className="flex justify-between items-start gap-3 mb-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-medium text-ink-dim flex items-center gap-1.5">
                {p.nombre}
                <LigaDeLaObra proyectoId={p.id!} />
              </h2>
              <div className="flex items-center gap-2 mt-1 text-xs text-ink-muted flex-wrap">
                <span>{p.cliente_nombre}</span>
                <span className="opacity-40">·</span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full ${ESTADO_STYLE[p.estado] ?? ""}`}
                >
                  {ESTADO_PROYECTO_LABELS[p.estado]}
                </span>
              </div>
              {p.descripcion && (
                <p className="text-xs text-ink-muted mt-2">{p.descripcion}</p>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap justify-end">
              {/* El estado de cuenta es lo que se manda: va junto a editar y
                  no escondido en un menú, porque se pide seguido y es el
                  mismo documento que el cliente ve en su portal. */}
              {/* El cobro se registra desde el proyecto (Mike, 20-nov-2026: «ya
                  puedo hacer el primer movimiento de un proyecto nuevo desde
                  la misma ventana de proyecto»). Abre el movimiento con el
                  proyecto puesto y, al guardar, regresa aquí. */}
              <Link
                href={`/movimientos/nuevo?tipo=ingreso&proyecto=${p.id}&volver=${encodeURIComponent(`/proyectos/${p.id}`)}`}
                data-registrar-cobro
                className="text-xs bg-ink text-cream rounded-xl px-3 py-1.5 hover:bg-ink/90 transition flex items-center gap-1"
              >
                <IconPlus size={13} />
                Registrar cobro
              </Link>
              <Link
                href={`/proyectos/${p.id}/estado-de-cuenta`}
                className="text-xs bg-white border border-black/10 rounded-xl px-3 py-1.5 hover:border-black/20 transition flex items-center gap-1"
              >
                <IconFileText size={13} />
                Estado de cuenta
              </Link>
              <button
                onClick={() => setEditMode("proyecto")}
                className="text-xs bg-white border border-black/10 rounded-xl px-3 py-1.5 hover:border-black/20 transition flex items-center gap-1"
              >
                <IconEdit size={13} />
                Editar el proyecto
              </button>
            </div>
          </div>

          {/* EL NÚMERO GRANDE ES EL SALDO POR COBRAR (Mike, 20-nov-2026: «En la
              pantalla de cada proyecto. El Saldo por cobrar es la cifra
              importante»). Sin IVA, igual que el estado de cuenta. El capital
              disponible (lo del banco) queda abajo, chico. */}
          <div className="bg-cream rounded-3xl p-6 mb-3" data-saldo-por-cobrar>
            <p className="text-xs text-ink-muted mb-1 font-medium">Saldo por cobrar <span className="text-[10px]">sin IVA</span></p>
            <p className="text-4xl font-medium tracking-tight text-ink-dim leading-none tabular-nums">
              {porCargar ? "Por cargar" : formatMonto(Math.max(0, porCobrar), "MXN")}
            </p>
            <p className="text-xs text-ink-muted mt-2">
              {porCargar
                ? "Sin conceptos de cobro todavía no hay precio"
                : `${formatMonto(p.precio_venta, "MXN")} precio − ${formatMonto(cobradoSinIva, "MXN")} cobrado`}
            </p>
            <p className="text-xs text-ink-muted mt-3 pt-3 border-t border-black/5" data-capital-disponible>
              Capital disponible <span className="font-medium text-ink-dim tabular-nums">{formatMonto(p.disponible ?? 0, "MXN")}</span>
              <span className="opacity-70"> · {formatMonto(p.cobrado, "MXN")} cobrado − {formatMonto(p.pagado, "MXN")} pagado</span>
            </p>
          </div>

          {/* Ingreso + Egreso side by side */}
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div className="bg-mint-50 rounded-2xl p-4">
              <p className="text-xs text-mint-label font-medium mb-2">Ingreso del cliente</p>
              <div className="flex justify-between text-xs text-mint-label mb-0.5">
                <span>Precio venta</span>
                <span className="font-medium" data-precio-venta>{porCargar ? "Por cargar" : formatMonto(p.precio_venta, "MXN")}</span>
              </div>
              <div className="flex justify-between text-sm text-mint-900 mb-1.5">
                <span>Cobrado <span className="text-[10px] text-mint-label">sin IVA</span></span>
                <span className="font-medium" data-cobrado-sin-iva>{formatMonto(cobradoSinIva, "MXN")}</span>
              </div>
              <div className="h-1.5 bg-white/50 rounded-full overflow-hidden">
                <div
                  className="h-full bg-mint-900"
                  style={{ width: `${Math.min(pctCobrado, 100)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-mint-label mt-1">
                {porCargar
                  ? <span>Sin precio no hay saldo: carga los conceptos de cobro</span>
                  : <>
                      <span data-pct-cobrado>{pctCobrado.toFixed(0)}% cobrado</span>
                      <span>{formatMonto(porCobrar, "MXN")} pendiente</span>
                    </>}
              </div>
              {(p.iva_cobrado ?? 0) > 0 && (
                <p className="text-[10px] text-mint-label mt-1" data-iva-cobrado>IVA cobrado, aparte: {formatMonto(p.iva_cobrado ?? 0, "MXN")}</p>
              )}
            </div>

            <div className="bg-mauve-50 rounded-2xl p-4">
              <p className="text-xs text-mauve-label font-medium mb-2">Egreso a proveedores</p>
              <div className="flex justify-between text-xs text-mauve-label mb-0.5">
                <span>Compromiso</span>
                <span className="font-medium">{formatMonto(p.compromiso_total, "MXN")}</span>
              </div>
              <div className="flex justify-between text-sm text-mauve-900 mb-1.5">
                <span>Pagado <span className="text-[10px] text-mauve-label">sin IVA</span></span>
                <span className="font-medium">{formatMonto(pagadoSinIva, "MXN")}</span>
              </div>
              <div className="h-1.5 bg-white/50 rounded-full overflow-hidden">
                <div
                  className="h-full bg-mauve-900"
                  style={{ width: `${Math.min(pctPagado, 100)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-mauve-label mt-1">
                <span>{pctPagado.toFixed(0)}% pagado</span>
                <span>{formatMonto(porPagar, "MXN")} pendiente</span>
              </div>
              {(p.iva_pagado ?? 0) > 0 && (
                <p className="text-[10px] text-mauve-label mt-1">IVA pagado, aparte: {formatMonto(p.iva_pagado ?? 0, "MXN")}</p>
              )}
            </div>
          </div>

          {/* Margen */}
          <div className="bg-white border border-black/5 rounded-2xl p-4 mb-4 flex justify-between items-center">
            <div>
              <p className="text-xs text-ink-muted">Margen proyectado</p>
              <p className="text-lg font-medium text-ink-dim">
                {porCargar ? "Precio por cargar" : formatMonto(p.margen_proyectado ?? 0, "MXN")}{" "}
                {!porCargar && p.precio_venta > 0 && (
                  <span className="text-xs text-mint-900 font-medium ml-1">
                    {((p.margen_proyectado / p.precio_venta) * 100).toFixed(0)}%
                  </span>
                )}
              </p>
            </div>
            <p className="text-xs text-ink-muted font-mono">
              {porCargar ? "—" : formatMonto(p.precio_venta, "MXN")} − {formatMonto(p.compromiso_total, "MXN")}
            </p>
          </div>

          {/* Cuándo se espera cobrar cuánto (contrato 0.72.0): el flujo
              proyectado pone cada parcialidad en su fecha, descontando lo
              ya cobrado en orden. Mike lo escogió con botones el 6-oct. */}
          {/* El precio del proyecto, por aparte de los ítems (contrato
              0.105.0). Mike, 18-nov: «Los precios de los proyectos se harán
              por aparte», con conceptos que se importan de quote101. */}
          <ConceptosDeCobro proyecto={p} alCambiar={() => { void loadProyecto(); }} />

          <PlanDePagos proyecto={p} />

          {/* Lo acordado con cada proveedor. Se llamaba «Partidas de
              proveedores»; desde que los ítems tienen su propia partida —el
              capítulo de la cotización— dos cosas distintas se llamaban
              igual en la misma pantalla. La tabla de la base sigue siendo
              `partidas`; lo que cambia es cómo se lee aquí. */}
          <div className="mb-4">
            <div className="flex justify-between items-baseline gap-3 mb-2">
              <h3 className="text-sm font-medium text-ink-dim">Compromisos con proveedores</h3>
              {/* 0.105.0 · Mike, 18-nov: «poner en dash los pagos pendientes
                  de cada proyecto a cada contratista». */}
              {debidoAContratistas > 0 && (
                <Link href="/pagos-pendientes" data-debido-contratistas className="text-xs text-mauve-900 tabular-nums hover:underline">
                  Por pagar: {formatMonto(debidoAContratistas, "MXN")}
                </Link>
              )}
            </div>
            {p.partidas.length === 0 ? (
              <div className="bg-white border border-black/5 rounded-2xl p-6 text-center text-xs text-ink-muted">
                Sin compromisos. Edita el proyecto para agregar, o ponles costo a las fases del cronograma en quell101.
              </div>
            ) : (
              <div className="bg-white border border-black/5 rounded-2xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-cream/50 text-xs text-ink-muted uppercase tracking-wide">
                    <tr>
                      <th className="text-left px-4 py-2 font-medium">Proveedor</th>
                      <th className="text-left px-4 py-2 font-medium hidden sm:table-cell">Se paga</th>
                      <th className="text-right px-4 py-2 font-medium">Acordado</th>
                      <th className="text-right px-4 py-2 font-medium hidden sm:table-cell">Pagado</th>
                      <th className="text-right px-4 py-2 font-medium">Pendiente</th>
                      <th className="text-right px-4 py-2 font-medium">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.partidas.map((pt: PartidaProyecto, i: number) => (
                      <tr key={pt.id ?? `${pt.proveedor_id}-${i}`} data-partida={pt.tarea_id ? "cronograma" : "mano"} className="border-t border-black/5">
                        <td className="px-4 py-3">
                          <p className="text-sm font-medium text-ink-dim">
                            {pt.proveedor_nombre || <span className="text-ink-muted">Sin responsable</span>}
                            {/* 0.73.0 · Nace de una fase del cronograma de quell101: el costo,
                                el responsable y la fecha se cambian allá (Mike, 6-oct). */}
                            {pt.tarea_id && <span className="ml-1.5 text-[10px] px-1.5 py-px rounded-full bg-sky-50 text-sky-900 align-middle" title="Nace de una fase del cronograma de quell101: ahí se cambia">del cronograma</span>}
                          </p>
                          {pt.concepto && (
                            <p className="text-[11px] text-ink-muted">{pt.concepto}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-ink-muted hidden sm:table-cell tabular-nums">
                          {pt.fecha_esperada ? formatDateShort(new Date(`${pt.fecha_esperada}T12:00:00`)) : "—"}
                        </td>
                        <td className="text-right px-4 py-3 text-sm text-ink-dim">
                          {formatMonto(pt.monto_acordado, "MXN")}
                        </td>
                        <td className="text-right px-4 py-3 text-sm text-ink-dim hidden sm:table-cell">
                          {formatMonto(pt.monto_pagado, "MXN")}
                        </td>
                        <td className="text-right px-4 py-3 text-sm text-ink-dim tabular-nums" data-partida-pendiente>
                          {pendientePorPartida(pt) > 0 ? formatMonto(pendientePorPartida(pt), "MXN") : <span className="text-ink-muted">—</span>}
                        </td>
                        <td className="text-right px-4 py-3">
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full ${PARTIDA_ESTADO_STYLE[pt.estado] ?? ""}`}
                          >
                            {pt.estado}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 11-dic-2026 · Los estados de cuenta que se mandaron con liga, y al
              picar uno, su bitácora (Mike: «abajo del proyecto»). */}
          <LigasEnviadas tipo="proyecto" id={p.id!} />

          {/* ¿Está repetido? Juntar dos proyectos que son el mismo
              (contrato 0.52.0). Mike, 29-sep: «quiero fusionar proyectos». */}
          <FusionarProyecto proyecto={p} onFusionado={() => { void loadProyecto(); }} />

          {/* Zona peligrosa */}
          <div className="mt-8 pt-6 border-t border-mauve-50">
            <h3 className="text-xs font-medium text-mauve-900 uppercase tracking-wide mb-2">
              Zona peligrosa
            </h3>
            <p className="text-xs text-ink-muted mb-3">
              Eliminar el proyecto <strong>no</strong> borra sus movimientos históricos.
            </p>
            {!confirmDelete ? (
              <button
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 border border-mauve-50 text-mauve-900 rounded-xl px-3 py-2 text-sm hover:bg-mauve-50 transition"
              >
                <IconTrash size={14} />
                Eliminar proyecto
              </button>
            ) : (
              <div className="bg-mauve-50 rounded-xl p-3 flex gap-2 items-center">
                <span className="text-xs text-mauve-900 flex-1">¿Confirmar eliminación?</span>
                <button
                  onClick={() => setConfirmDelete(false)}
                  disabled={deleting}
                  className="text-xs text-mauve-900 px-2 py-1.5 hover:underline"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  className="bg-mauve-900 text-cream rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40 transition"
                >
                  {deleting ? "Eliminando…" : "Sí, eliminar"}
                </button>
              </div>
            )}
          </div>
        </>
      ) : (
        <ProyectoEditForm
          proyecto={p}
          proveedores={proveedores}
          nombre={nombre}
          setNombre={setNombre}
          descripcion={descripcion}
          setDescripcion={setDescripcion}
          precioVenta={precioVenta}
          setPrecioVenta={setPrecioVenta}
          estado={estado}
          setEstado={setEstado}
          ivaIncluido={ivaIncluido}
          setIvaIncluido={setIvaIncluido}
          fechaInicio={fechaInicio}
          setFechaInicio={setFechaInicio}
          partidas={partidasEdit}
          setPartidas={setPartidasEdit}
          onSave={handleSave}
          onCancel={() => {
            setEditMode("no");
            loadProyecto();
          }}
          saving={saving}
          error={error}
          notice={notice}
        />
      )}
    </div>
  );
}

// --- Edit form (extracted for clarity) ---

interface EditFormProps {
  proyecto: Proyecto;
  proveedores: Proveedor[];
  nombre: string;
  setNombre: (v: string) => void;
  descripcion: string;
  setDescripcion: (v: string) => void;
  precioVenta: string;
  setPrecioVenta: (v: string) => void;
  estado: EstadoProyecto;
  setEstado: (v: EstadoProyecto) => void;
  /** Cómo lleva el IVA esta obra en su estado de cuenta (contrato 0.39.0). */
  ivaIncluido: boolean;
  setIvaIncluido: (v: boolean) => void;
  fechaInicio: string;
  setFechaInicio: (v: string) => void;
  partidas: PartidaForm[];
  setPartidas: React.Dispatch<React.SetStateAction<PartidaForm[]>>;
  onSave: (e: React.FormEvent) => void;
  onCancel: () => void;
  saving: boolean;
  error: string;
  notice: string;
}

function ProyectoEditForm(props: EditFormProps) {
  const addPartida = () => {
    props.setPartidas([
      ...props.partidas,
      { proveedor_id: "", proveedor_nombre: "", concepto: "", monto_acordado: "0" },
    ]);
  };
  const updatePartida = (i: number, patch: Partial<PartidaForm>) => {
    props.setPartidas((prev) => prev.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  };
  const removePartida = (i: number) => {
    props.setPartidas((prev) => prev.filter((_, idx) => idx !== i));
  };

  const compromiso = props.partidas.reduce(
    (s, p) => s + (parseFloat(p.monto_acordado) || 0),
    0
  );
  const precioNum = parseFloat(props.precioVenta) || 0;

  return (
    <form onSubmit={props.onSave} className="space-y-4">
      <h2 className="text-lg font-medium text-ink-dim">
        Editar el proyecto
      </h2>

      <div>
        <label className="text-xs font-medium text-ink-dim block mb-1.5">Nombre</label>
        <input
          type="text"
          required
          value={props.nombre}
          onChange={(e) => props.setNombre(e.target.value)}
          className="w-full bg-white border border-black/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-ink/40 transition"
        />
      </div>
      <div>
        <label className="text-xs font-medium text-ink-dim block mb-1.5">Descripción</label>
        <textarea
          value={props.descripcion}
          onChange={(e) => props.setDescripcion(e.target.value)}
          rows={2}
          className="w-full bg-white border border-black/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-ink/40 resize-none transition"
        />
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className="text-xs font-medium text-ink-dim block mb-1.5">Estado</label>
          <select
            value={props.estado}
            onChange={(e) => props.setEstado(e.target.value as EstadoProyecto)}
            className="w-full bg-white border border-black/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-ink/40 transition"
          >
            {Object.entries(ESTADO_PROYECTO_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs font-medium text-ink-dim block mb-1.5">Fecha inicio</label>
          <input
            type="date"
            value={props.fechaInicio}
            onChange={(e) => props.setFechaInicio(e.target.value)}
            className="w-full bg-white border border-black/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-ink/40 transition"
          />
        </div>
        <div>
          <label className="text-xs font-medium text-ink-dim block mb-1.5">Precio venta</label>
          {/* Se lee, no se captura aquí: desde el 18-nov-2026 (contrato
              0.105.0) es la suma de los conceptos de cobro, que se cargan en
              «Precio del proyecto» o se importan de quote101. */}
          <p className="w-full bg-cream/60 border border-black/5 rounded-xl px-3 py-2 text-sm text-ink-dim tabular-nums" data-precio-venta-leido>
            {formatMonto(parseFloat(props.precioVenta) || 0, "MXN")}
          </p>
        </div>
      </div>

      {/* 0.107.0 · Aquí se escogía «Más IVA» o «IVA incluido». Ya no: Mike,
          18-nov-2026, «los conceptos son antes de IVA y los cobros (facturas)
          se contabilizan en el estado de cuenta sin IVA». El precio va sin IVA
          siempre, y el IVA que se cobra se ve aparte. */}
      <p className="text-[11px] text-ink-muted" data-precio-sin-iva>
        El precio va <b>sin IVA</b>. En el estado de cuenta, lo cobrado también se cuenta sin IVA y el
        IVA que se cobró se ve aparte.
      </p>

      <div className="pt-2">
        <div className="flex justify-between items-baseline mb-2">
          <label className="text-xs font-medium text-ink-dim">Partidas de proveedores</label>
          <button
            type="button"
            onClick={addPartida}
            className="text-xs text-ink hover:underline flex items-center gap-1"
          >
            <IconPlus size={12} />
            Agregar
          </button>
        </div>
        {props.partidas.length === 0 ? (
          <div className="bg-cream/60 rounded-xl p-4 text-center text-xs text-ink-muted">
            Sin partidas.
          </div>
        ) : (
          <div className="space-y-2">
            {props.partidas.map((p, i) => (
              <div
                key={i}
                className="bg-white border border-black/10 rounded-xl p-3 flex gap-2 items-start"
              >
                <select
                  value={p.proveedor_id}
                  onChange={(e) => {
                    const prov = props.proveedores.find((x) => x.id === e.target.value);
                    updatePartida(i, {
                      proveedor_id: e.target.value,
                      proveedor_nombre: prov?.nombre ?? "",
                    });
                  }}
                  className="flex-1 min-w-0 bg-bg border border-black/10 rounded-lg px-2 py-1.5 text-xs focus:outline-none"
                >
                  <option value="">— Proveedor —</option>
                  {props.proveedores.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.nombre}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Concepto"
                  value={p.concepto}
                  onChange={(e) => updatePartida(i, { concepto: e.target.value })}
                  className="flex-1 min-w-0 bg-bg border border-black/10 rounded-lg px-2 py-1.5 text-xs focus:outline-none"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Monto"
                  value={p.monto_acordado}
                  onChange={(e) => updatePartida(i, { monto_acordado: e.target.value })}
                  className="w-24 bg-bg border border-black/10 rounded-lg px-2 py-1.5 text-xs focus:outline-none text-right"
                />
                <button
                  type="button"
                  onClick={() => removePartida(i)}
                  className="text-ink-muted hover:text-mauve-900 p-1"
                >
                  <IconTrash size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
        {(props.partidas.length > 0 || precioNum > 0) && (
          <div className="mt-3 bg-cream rounded-xl p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-ink-muted">Compromiso total</span>
              <span className="font-medium text-mauve-900">
                {formatMontoExact(compromiso)}
              </span>
            </div>
            <div className="flex justify-between mt-1">
              <span className="text-ink-muted">Margen proyectado</span>
              <span
                className={`font-medium ${precioNum - compromiso >= 0 ? "text-mint-900" : "text-mauve-900"}`}
              >
                {formatMontoExact(precioNum - compromiso)}
              </span>
            </div>
          </div>
        )}
      </div>

      {props.error && (
        <p className="text-xs text-mauve-900 bg-mauve-50 px-3 py-2 rounded-xl">{props.error}</p>
      )}
      {props.notice && (
        <p className="text-xs text-mint-900 bg-mint-50 px-3 py-2 rounded-xl">{props.notice}</p>
      )}

      <div className="flex gap-2 pt-2">
        <button
          type="button"
          onClick={props.onCancel}
          className="bg-transparent border border-black/15 rounded-xl px-4 py-2 text-sm text-ink-dim hover:bg-white transition"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={props.saving || !props.nombre.trim()}
          className="bg-ink text-cream rounded-xl px-5 py-2 text-sm font-medium hover:bg-ink/90 disabled:opacity-50 transition"
        >
          {props.saving ? "Guardando…" : "Guardar cambios"}
        </button>
      </div>
    </form>
  );
}

