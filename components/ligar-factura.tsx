"use client";

/* Ligar una factura a un pago, preguntando cuando el pago es el SUBTOTAL.
 *
 * Mike, 8-dic-2026: «algunas veces depende de en qué ventana lo ingrese, los
 * considera con IVA y a veces sin IVA (…) uno era de 75k más IVA y lo tomó
 * como 75k ya con IVA incluido». El monto de un pago es lo que entró o salió,
 * con IVA. Si es justo el subtotal de la factura, la API (0.117.0) contesta
 * `parece_sin_iva` en vez de ligarlo callado como abono, y aquí se pregunta
 * con dos botones —Mike, con botones: «Preguntar al ligar»—. Todas las
 * pantallas que ligan una factura pasan por aquí: el detalle de la factura,
 * «Por ligar», las facturas de un pago en el estado de cuenta y el formulario
 * del movimiento. */

import { useCallback, useRef, useState } from "react";
import { ligarCfdi } from "@/lib/fiscal";
import { ErrorApi } from "@/lib/api/cliente";
import { formatMontoExact } from "@/lib/format";
import { Dialogo } from "@/components/fiscal/ui";

type Respuesta = "con_iva" | "abono" | null;
interface Detalle { monto: number; subtotal: number; iva: number; total: number; con_iva: number }
const pesos = (centavos: number) => formatMontoExact(centavos / 100, "MXN");

/** `ligar(cfdi, pago, aplica?)` liga, o pregunta y liga, o no liga si se
 *  cancela (devuelve false). `pregunta` va en la pantalla, una sola vez. */
export function useLigarFactura() {
  const [detalle, setDetalle] = useState<Detalle | null>(null);
  const responder = useRef<(r: Respuesta) => void>(() => {});

  const ligar = useCallback(async (cfdiId: string, movimientoId: string, aplica?: number): Promise<boolean> => {
    try {
      await ligarCfdi(cfdiId, movimientoId, aplica);
      return true;
    } catch (e) {
      if (!(e instanceof ErrorApi && e.error === "parece_sin_iva")) throw e;
      const r = await new Promise<Respuesta>((listo) => { responder.current = listo; setDetalle(e.detalle as Detalle); });
      setDetalle(null);
      if (!r) return false;
      await ligarCfdi(cfdiId, movimientoId, aplica, r);
      return true;
    }
  }, []);

  const pregunta = detalle && (
    <Dialogo alCerrar={() => responder.current(null)} data-pregunta-subtotal>
      <p className="text-sm font-medium text-ink-dim mb-1">¿De cuánto fue el pago?</p>
      <p className="text-xs text-ink-muted mb-4">
        Está capturado por <b className="text-ink-dim tabular-nums">{pesos(detalle.monto)}</b> y la factura es de{" "}
        <span className="tabular-nums">{pesos(detalle.subtotal)} + IVA {pesos(detalle.iva)} = {pesos(detalle.total)}</span>.
        Ese monto es igual al subtotal: casi siempre quiere decir que se capturó sin IVA.
      </p>
      <div className="grid gap-2">
        <button type="button" data-subtotal-con-iva onClick={() => responder.current("con_iva")}
          className="bg-ink text-cream rounded-xl px-3 py-2.5 text-sm font-medium">
          Fue de {pesos(detalle.con_iva)} con IVA · corrige el monto
        </button>
        <button type="button" data-subtotal-abono onClick={() => responder.current("abono")}
          className="border border-black/15 rounded-xl px-3 py-2.5 text-sm text-ink-dim">
          Fue un abono de {pesos(detalle.monto)} · a la factura le faltan {pesos(detalle.con_iva - detalle.monto)}
        </button>
        <button type="button" onClick={() => responder.current(null)} className="text-xs text-ink-muted py-1">Cancelar, no ligar</button>
      </div>
    </Dialogo>
  );

  return { ligar, pregunta };
}
