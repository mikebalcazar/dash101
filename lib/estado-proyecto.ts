/* El estado de cuenta de UN proyecto · contrato 0.39.0 de la suite.
 *
 * Mike, 21-sep: «necesito poder exportar un estado de cuenta en pdf y un
 * excel con lo siguiente de cada proyecto: saldo general, lista de productos
 * en proyecto, subtotal, IVA y total de proyecto completo, movimientos de
 * proyecto (pagos), fecha del día que se genera el status. Creo que esto es
 * lo mismo que el cliente podría descargar desde peek101».
 *
 * AQUÍ NO SE CALCULA NADA. Todos los totales llegan resueltos de la API,
 * que es la misma ruta que abre peek101. Si esta pantalla sumara por su
 * cuenta, el día que una de las dos cambie el documento de la empresa y el
 * del cliente dirían cosas distintas, y el que se daría cuenta es él.
 *
 * Lo único que pasa aquí es la conversión a PESOS, una sola vez, porque
 * este documento se imprime y se manda.
 */

import { pedir } from './api/cliente';
import { apiBase, org } from './fuente';

const aPesos = (centavos: unknown) => Math.round(Number(centavos ?? 0)) / 100;

export interface RenglonDelEstado {
  id: string;
  clave: string | null;
  nombre: string;
  descripcion: string | null;
  tipo: string | null;
  cantidad: number;
  /** En PESOS. */
  precio_unitario: number;
  /** En PESOS. */
  importe: number;
  /** De qué modelo del catálogo es, si está agrupado. */
  producto_nombre: string | null;
  partida: string | null;
  fecha_entrega: string | null;
}

/** 0.107.0 · Una factura que respalda un pago, como la manda `/estado`. */
export interface FacturaDelPago {
  id: string;
  uuid: string;
  serie: string | null;
  folio: string | null;
  fecha: string;
  /** En PESOS. */
  total: number;
  /** En PESOS: cuánto de este pago cubre esa factura. */
  monto_aplicado: number;
}

/** 0.111.0 · Una factura ligada a la que le falta pago. En PESOS. */
export interface FacturaPorCompletar {
  id: string; uuid: string; serie: string | null; folio: string | null; fecha: string;
  subtotal: number; total: number; ligado: number;
  /** Lo que falta, con IVA y sin IVA (la cuenta del proyecto va sin IVA). */
  falta: number; falta_sin_iva: number;
}

export interface PagoDelEstado {
  id: string;
  fecha: string;
  /** En PESOS: lo que tocó el banco, con IVA. */
  monto: number;
  /** 0.107.0 · En PESOS: el subtotal, que es lo que cuenta en el estado de
   *  cuenta del proyecto (Mike, 18-nov-2026: «los cobros (facturas) se
   *  contabilizan en el estado de cuenta sin IVA»). */
  sin_iva: number;
  /** 0.107.0 · En PESOS: el IVA del pago, que va aparte. */
  iva: number;
  descripcion: string | null;
  cuenta_nombre: string | null;
  facturado: boolean;
  requiere_factura: boolean;
  /** 0.107.0 · las facturas vigentes que lo respaldan. */
  facturas: FacturaDelPago[];
}

/** «A-123» si la factura trae serie y folio; si no, el principio del UUID. */
export const nombreDeFactura = (f: Pick<FacturaDelPago, 'serie' | 'folio' | 'uuid'>) =>
  [f.serie, f.folio].filter(Boolean).join('-') || f.uuid.slice(0, 8).toUpperCase();

/** 0.105.0 · Un concepto de cobro como lo pinta el estado de cuenta. */
export interface ConceptoDelEstado {
  id: string;
  /** 0.108.0 · El producto, aparte de su descripción. '' si no tiene. */
  nombre: string;
  /** 0.109.0 · La sección dentro de su cotización («N01»). '' sin sección. */
  seccion: string;
  descripcion: string;
  cantidad: number;
  /** En PESOS. */
  precio_unitario: number;
  /** En PESOS. */
  importe: number;
}
/** 0.105.0 · Los conceptos de una cotización importada —«Cotización 2 ·
 *  COT-000014 · Planta alta»— o los escritos a mano («Otros conceptos»). */
export interface GrupoDelEstado {
  cotizacion_id: string | null;
  folio: string | null;
  nombre: string;
  numero: number | null;
  /** En PESOS. */
  importe: number;
  conceptos: ConceptoDelEstado[];
}

export interface EstadoDelProyecto {
  /** La pone el SERVIDOR, no el reloj de quien imprime. */
  generado_at: string;
  proyecto: { id: string; nombre: string; estado: string; fecha_inicio: string | null; fecha_cierre: string | null };
  cliente: { id: string; nombre: string; rfc: string | null; correo: string | null; telefono: string | null } | null;
  /** Quien vende: la empresa, con su RFC. */
  empresa: { id: string; nombre: string; rfc: string | null; moneda: string | null } | null;
  /** Hasta 0.104 eran los ítems vendidos; desde 0.105.0 son los conceptos. */
  items: RenglonDelEstado[];
  /** 0.105.0 · los conceptos de cobro, agrupados por cotización. */
  grupos: GrupoDelEstado[];
  movimientos: PagoDelEstado[];
  /** 0.111.0 · Las facturas de sus pagos a las que todavía les falta pago
   *  (Mike, 19-nov-2026: «necesito una nota grande que faltan 100k de pago
   *  para acompletar factura»). En PESOS. */
  facturas_por_completar: FacturaPorCompletar[];
  /** Todo en PESOS, menos `tasa_iva`, que va en PUNTOS BASE (1600 = 16 %).
   *  0.107.0 · SIN IVA: subtotal = total = precio (los conceptos); `cobrado`
   *  es la suma de subtotales; `saldo`, la resta; `iva_cobrado` va aparte
   *  (`iva` dice lo mismo); `cobrado_con_iva` es lo que tocó el banco. */
  totales: {
    subtotal: number; iva: number; total: number;
    iva_cobrado: number; cobrado_con_iva: number;
    tasa_iva: number; iva_incluido: boolean;
    /** null: el precio está por cargar y no hay contra qué restar. */
    cobrado: number; saldo: number | null; piezas: number;
    /** 0.105.0 · sin conceptos de cobro todavía. */
    precio_por_cargar: boolean;
    /** Lo que decía antes del 18-nov-2026, mientras se carga. En PESOS. */
    precio_anterior: number | null;
  };
}

const grupo = (g: Record<string, any>): GrupoDelEstado => ({
  cotizacion_id: g.cotizacion_id ?? null, folio: g.folio ?? null, nombre: String(g.nombre ?? ''),
  numero: g.numero ?? null, importe: aPesos(g.importe),
  conceptos: ((g.conceptos ?? []) as Array<Record<string, any>>).map((c) => ({
    id: String(c.id), nombre: String(c.nombre ?? ''), seccion: String(c.seccion ?? ''), descripcion: String(c.descripcion ?? ''), cantidad: Number(c.cantidad ?? 1),
    precio_unitario: aPesos(c.precio_unitario), importe: aPesos(c.monto),
  })),
});

/** Cómo se titula un grupo de conceptos en el papel. */
export const tituloDelGrupo = (g: Pick<GrupoDelEstado, 'cotizacion_id' | 'folio' | 'nombre' | 'numero'>): string =>
  g.cotizacion_id
    ? `Cotización ${g.numero ?? ''}${g.folio ? ' · ' + g.folio : ''}${g.nombre ? ' · ' + g.nombre : ''}`
    : g.nombre || 'Otros conceptos';

/** Quien vende es LA EMPRESA. El contrato 0.63.0 todavía manda ese bloque
 *  con el nombre de antes, por compatibilidad; aquí se acepta con cualquiera
 *  de los dos y las pantallas sólo conocen `empresa`. */
function quienVende(r: Record<string, any>): EstadoDelProyecto['empresa'] {
  const e = r.empresa ?? r.negocio;
  return e ? { id: String(e.id), nombre: String(e.nombre ?? ''), rfc: e.rfc ?? null, moneda: e.moneda ?? 'MXN' } : null;
}

export async function estadoDelProyecto(proyecto_id: string): Promise<EstadoDelProyecto> {
  return estadoDesdeApi(await pedir<Record<string, any>>(`/orgs/${org()}/proyectos/${encodeURIComponent(proyecto_id)}/estado`));
}

/** La respuesta de la API (en centavos) vuelta estado de cuenta (en pesos).
 *  Aparte de la lectura porque la liga congelada (/v/:token, 11-dic-2026)
 *  trae ese mismo JSON guardado y se pinta con lo mismo. */
export function estadoDesdeApi(r: Record<string, any>): EstadoDelProyecto {
  return {
    generado_at: String(r.generado_at),
    proyecto: {
      id: String(r.proyecto.id), nombre: String(r.proyecto.nombre ?? ''),
      estado: String(r.proyecto.estado ?? ''),
      fecha_inicio: r.proyecto.fecha_inicio ?? null, fecha_cierre: r.proyecto.fecha_cierre ?? null,
    },
    cliente: r.cliente
      ? { id: String(r.cliente.id), nombre: String(r.cliente.nombre ?? ''), rfc: r.cliente.rfc ?? null,
          correo: r.cliente.correo ?? null, telefono: r.cliente.telefono ?? null }
      : null,
    empresa: quienVende(r),
    items: (r.items ?? []).map((i: Record<string, any>) => ({
      id: String(i.id), clave: i.clave ?? null, nombre: String(i.nombre ?? ''),
      descripcion: i.descripcion ?? null, tipo: i.tipo ?? null,
      cantidad: Number(i.cantidad ?? 1),
      precio_unitario: aPesos(i.precio_unitario), importe: aPesos(i.importe),
      producto_nombre: i.producto_nombre ?? null,
      partida: i.partida ?? null, fecha_entrega: i.fecha_entrega ?? null,
    })),
    grupos: ((r.grupos ?? []) as Array<Record<string, any>>).map(grupo),
    facturas_por_completar: ((r.facturas_por_completar ?? []) as Array<Record<string, any>>).map((f) => ({
      id: String(f.id), uuid: String(f.uuid ?? ''), serie: f.serie ?? null, folio: f.folio ?? null, fecha: String(f.fecha ?? ''),
      subtotal: aPesos(f.subtotal), total: aPesos(f.total), ligado: aPesos(f.ligado), falta: aPesos(f.falta), falta_sin_iva: aPesos(f.falta_sin_iva),
    })),
    movimientos: (r.movimientos ?? []).map((m: Record<string, any>) => ({
      id: String(m.id), fecha: String(m.fecha ?? ''), monto: aPesos(m.monto),
      sin_iva: aPesos(m.sin_iva ?? m.monto), iva: aPesos(m.iva),
      descripcion: m.descripcion ?? null, cuenta_nombre: m.cuenta_nombre ?? null,
      facturado: Boolean(m.facturado), requiere_factura: Boolean(m.requiere_factura),
      facturas: ((m.facturas ?? []) as Array<Record<string, any>>).map((f) => ({
        id: String(f.id), uuid: String(f.uuid ?? ''), serie: f.serie ?? null, folio: f.folio ?? null,
        fecha: String(f.fecha ?? ''), total: aPesos(f.total), monto_aplicado: aPesos(f.monto_aplicado),
      })),
    })),
    totales: {
      subtotal: aPesos(r.totales.subtotal), iva: aPesos(r.totales.iva), total: aPesos(r.totales.total),
      iva_cobrado: aPesos(r.totales.iva_cobrado ?? r.totales.iva), cobrado_con_iva: aPesos(r.totales.cobrado_con_iva ?? r.totales.cobrado),
      tasa_iva: Number(r.totales.tasa_iva ?? 1600), iva_incluido: Boolean(r.totales.iva_incluido),
      cobrado: aPesos(r.totales.cobrado),
      saldo: r.totales.saldo === null ? null : aPesos(r.totales.saldo),
      piezas: Number(r.totales.piezas ?? 0),
      precio_por_cargar: Boolean(r.totales.precio_por_cargar),
      precio_anterior: r.totales.precio_anterior == null ? null : aPesos(r.totales.precio_anterior),
    },
  };
}

/* ─────────────── el desglose, sólo para la vista previa ───────────────
 *
 * ESTA ES LA ÚNICA CUENTA QUE SE HACE DEL LADO DE LA PANTALLA, y existe por
 * una razón concreta: en «Editar el proyecto», cuando alguien pica «IVA
 * incluido», todavía no hay nada guardado que preguntarle al servidor. Sin
 * esto, la consecuencia de ese botón se vería hasta después de guardar, en
 * un papel que a lo mejor ya se mandó.
 *
 * Es la MISMA fórmula que `estadoDelProyecto` en la API —enteros y puntos
 * base, no 0.16— y está medida contra los mismos casos. El documento sigue
 * saliendo del servidor: esto no lo alimenta, sólo lo anticipa.
 */
export function desglose(
  venta: number,
  iva_incluido: boolean,
  tasa_iva = 1600,
): { subtotal: number; iva: number; total: number } {
  /* En centavos para la cuenta y de vuelta a pesos al final, que es lo que
   * hace el servidor. Hacerla en pesos con decimales es donde aparecen los
   * 0.005 que luego no cuadran contra el papel. */
  const c = Math.round(venta * 100);
  const tasa = Math.max(0, Math.trunc(tasa_iva));
  const subtotal = iva_incluido ? Math.round((c * 10000) / (10000 + tasa)) : c;
  const iva = iva_incluido ? c - subtotal : Math.round((c * tasa) / 10000);
  return { subtotal: subtotal / 100, iva: iva / 100, total: (subtotal + iva) / 100 };
}

/** La liga para bajar el mismo estado de cuenta en Excel.
 *
 *  El archivo lo arma la API —`GET …/estado.xlsx`— y no esta pantalla: lo
 *  baja también el cliente desde peek101, y dos armadores del mismo archivo
 *  es la manera segura de que un día no digan lo mismo.
 *
 *  Va como liga y no como `fetch` + Blob a propósito: el navegador ya sabe
 *  bajar archivos, respeta el nombre que manda la cabecera, y así no queda
 *  un `createObjectURL` que alguien se olvide de revocar. */
export const ligaDelExcel = (proyecto_id: string) =>
  `${apiBase()}/orgs/${org()}/proyectos/${encodeURIComponent(proyecto_id)}/estado.xlsx`;
