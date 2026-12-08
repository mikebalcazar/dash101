"use client";

/* Las piezas que comparten las cuatro pantallas de órdenes. Viven aquí para
 * que el estado de una orden se pinte igual en la lista, en el buzón y en el
 * detalle: tres colores distintos para «devuelta» serían tres pantallas que
 * parecen de apps distintas. */

import Link from "next/link";
import { ESTADO_ORDEN, TIPO_ORDEN, vencida, type Orden } from "@/lib/ordenes";
import { formatMontoExact } from "@/lib/format";
import { IconReceiptRefund, IconShoppingCart } from "@tabler/icons-react";

const COLOR: Record<Orden["estado"], string> = {
  en_buzon: "bg-sky-50 text-sky-900",
  devuelta: "bg-mauve-50 text-mauve-900",
  pagada: "bg-mint-50 text-mint-900",
  rechazada: "bg-cream text-ink-muted",
  // 0.86.0 · la canceló quien la pidió: sin relleno, sólo el contorno.
  // Ya no cuenta, y no tiene por qué competir con lo que sigue vivo.
  cancelada: "bg-transparent text-ink-muted border border-black/10",
};

export function Estado({ orden }: { orden: Orden }) {
  return (
    <span className={`inline-block rounded-lg px-2 py-0.5 text-[11px] font-medium ${COLOR[orden.estado]}`}>
      {ESTADO_ORDEN[orden.estado]}
    </span>
  );
}

/** «Reembolso», cuando lo es. Una compra no lleva marca: es lo de siempre,
 *  y marcar las dos sólo le quitaría fuerza a la que importa distinguir. */
export function Tipo({ orden }: { orden: Orden }) {
  if (orden.tipo !== "reembolso") return null;
  return (
    <span className="inline-block rounded-lg px-2 py-0.5 text-[11px] font-medium bg-cream text-ink-dim border border-black/10">
      {TIPO_ORDEN.reembolso}
    </span>
  );
}

/** A quién se le paga: al proveedor en una compra, a quien la pidió en un
 *  reembolso. En texto (`aQuien`) porque Compras también filtra por él. */
export const aQuien = (orden: Orden) => orden.tipo === "reembolso"
  ? `a ${orden.solicitante_nombre || orden.solicitante_correo || "quien lo pidió"}`
  : orden.proveedor_nombre || "sin proveedor";
export function AQuien({ orden }: { orden: Orden }) {
  return <>{aQuien(orden)}</>;
}

/** La fecha máxima de pago, y en rojo si ya se pasó. Se compara por día: una
 *  orden que vence hoy no está vencida a las nueve de la mañana. */
export function Vence({ orden }: { orden: Orden }) {
  if (!orden.fecha_maxima_pago) return <span className="text-ink-muted">sin fecha</span>;
  const tarde = vencida(orden);
  return (
    <span className={tarde ? "text-mauve-900 font-medium" : "text-ink-muted"}>
      {tarde ? "venció el " : "vence el "}
      {orden.fecha_maxima_pago}
    </span>
  );
}

/** De qué proyecto es una orden, en una palabra. Mike, 20-nov-2026, pidiendo
 *  un reembolso: «no hay un lugar donde diga de qué proyecto es». El proyecto
 *  se escogía al pedir y luego ninguna pantalla lo enseñaba; el nombre ya
 *  viaja con la orden (API 0.113.0). Sin proyecto, «Gasto general»: que no
 *  diga nada se leería como «se les olvidó ponerlo». */
export function DeProyecto({ orden }: { orden: Orden }) {
  if (orden.proyecto_nombre) return <span data-proyecto={orden.proyecto_id ?? ""}>{orden.proyecto_nombre}</span>;
  // Con proyecto pero sin nombre (una API anterior): mejor nada que un «gasto general» falso.
  if (orden.proyecto_id) return null;
  return <span data-proyecto="">Gasto general</span>;
}

/** El renglón de dinero de una orden: el total grande y, si trae factura, el
 *  desglose debajo en chico. Siempre en PESOS: `lib/ordenes.ts` ya los
 *  convirtió. */
export function Dinero({ orden }: { orden: Orden }) {
  return (
    <div className="text-right">
      <p className="text-sm font-medium text-ink-dim tabular-nums">
        {formatMontoExact(orden.monto, orden.moneda)}
      </p>
      {orden.con_factura && (
        <p className="text-[11px] text-ink-muted tabular-nums">
          {formatMontoExact(orden.subtotal, orden.moneda)} + IVA {formatMontoExact(orden.iva, orden.moneda)}
        </p>
      )}
    </div>
  );
}

export const CAJA =
  "w-full bg-white border border-black/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-ink/40 transition";
export const CAJA_NUM = `${CAJA} text-right tabular-nums`;
export const ETIQUETA = "block text-xs font-medium text-ink-muted mb-1";
export const BOTON =
  "bg-ink hover:bg-ink/90 text-cream rounded-xl px-4 py-2.5 text-sm font-medium transition disabled:opacity-40";

/** La fecha en que se pidió, corta: «2 oct 26». */
const fechaDeLaOc = (iso: string) =>
  new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "2-digit", timeZone: "America/Mexico_City" });

/** Los renglones del buzón, uno por orden y en una sola línea (Mike,
 *  7-dic-2026: «Sobre un renglón dame: Monto - ícono de rembolso o pago -
 *  proveedor - proyecto - fecha de la OC»; 8-dic: «Agrega una columna de
 *  concepto y de # de orden»). El concepto largo se corta y sale completo al
 *  pasar el cursor; la vencida se tiñe. Los pinta igual
 *  Compras, el buzón y el inicio. En el teléfono proveedor y proyecto van uno
 *  sobre otro en la misma celda. */
export function FilasBuzon({ filas }: { filas: Orden[] }) {
  const columnas = "grid grid-cols-[5.5rem_1rem_1fr_3.25rem] sm:grid-cols-[6rem_1rem_5rem_minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)_4.5rem] gap-2 sm:gap-3 items-center";
  return (
    <div className="bg-white border border-black/5 rounded-2xl overflow-hidden">
      <div className={`${columnas} hidden sm:grid px-3 py-2 text-[10px] uppercase tracking-wide text-ink-muted border-b border-black/5`}>
        <span className="text-right">Monto</span><span /><span># Orden</span><span>Proveedor</span><span>Concepto</span><span>Proyecto</span><span className="text-right">Fecha OC</span>
      </div>
      {filas.map((o) => (
        <Link
          key={o.id}
          href={`/ordenes/${o.id}`}
          data-orden={o.id}
          title={`${o.folio} · ${o.concepto}`}
          className={`${columnas} px-3 py-2.5 border-b border-black/5 last:border-b-0 hover:bg-cream/50 transition text-sm ${
            vencida(o) ? "bg-mauve-50/40" : ""
          }`}
        >
          <span className="text-right font-medium text-ink-dim tabular-nums">{formatMontoExact(o.monto, o.moneda)}</span>
          <span data-tipo={o.tipo} aria-label={TIPO_ORDEN[o.tipo]} className="text-ink-muted">
            {o.tipo === "reembolso" ? <IconReceiptRefund size={16} /> : <IconShoppingCart size={16} />}
          </span>
          <span className="hidden sm:block text-xs text-ink-muted tabular-nums" data-folio>{o.folio}</span>
          <span className="min-w-0 sm:contents">
            <span className="block truncate text-ink-dim"><AQuien orden={o} /></span>
            <span className="hidden sm:block truncate text-ink-dim" data-concepto>{o.concepto}</span>
            <span className="block truncate text-xs sm:text-sm text-ink-muted"><DeProyecto orden={o} /></span>
          </span>
          <span className="text-right text-[11px] sm:text-xs text-ink-muted tabular-nums">{fechaDeLaOc(o.creado_at)}</span>
        </Link>
      ))}
    </div>
  );
}
