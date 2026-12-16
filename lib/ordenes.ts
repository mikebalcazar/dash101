/* Órdenes de compra · contrato 0.21.0 de la suite.
 *
 * Encargo del chat de dash101 (19-sep-2026). El módulo habla con
 * `/orgs/:o/ordenes/*`, que NO es el CRUD genérico: esas tablas no salen por
 * ahí a propósito, porque un miembro tiene que ver sólo SUS órdenes y ese
 * filtro lo hace el servidor.
 *
 * DINERO: la API guarda centavos enteros; las pantallas de dash101 siempre
 * han trabajado en pesos. La conversión vive AQUÍ y en un solo lugar, igual
 * que en `lib/api/adaptar.ts`. Una pantalla que reciba centavos y los pinte
 * con `formatMonto` enseña cien veces de más, y eso no truena: sólo miente.
 */

import { aCentavos, aPesos } from './api/adaptar';
import { listar, pedir } from './api/cliente';
import { apiBase, org } from './fuente';

/** `cancelada` desde el contrato 0.86.0 (9-oct-2026): la canceló quien la
 *  pidió desde supply101 porque ya no se necesita. No se paga, no se
 *  devuelve, no se rechaza y no cuenta como dinero que se debe. */
export type EstadoOrden = 'en_buzon' | 'devuelta' | 'pagada' | 'rechazada' | 'cancelada';

/** Contrato 0.47.0 · Una compra se le paga a un proveedor; un reembolso se le
 *  regresa a quien puso el dinero. Mike, 28-sep-2026: «poner una opción en el
 *  tipo de orden si es reembolso o compra». Mismo camino, otro folio (RE-) y
 *  otra categoría en el egreso. */
export type TipoOrden = 'compra' | 'reembolso';

export const TIPO_ORDEN: Record<TipoOrden, string> = {
  compra: 'Compra',
  reembolso: 'Reembolso',
};

export interface Orden {
  id: string;
  folio: string;
  tipo: TipoOrden;
  solicitante_usuario_id: string;
  solicitante_correo: string | null;
  solicitante_nombre: string | null;
  proveedor_id: string | null;
  proveedor_nombre: string | null;
  proyecto_id: string | null;
  /** El nombre del proyecto (API 0.113.0); null si es gasto general. */
  proyecto_nombre?: string | null;
  partida_id: string | null;
  concepto: string;
  /** En PESOS. */
  monto: number;
  moneda: string;
  con_factura: boolean;
  /** En PESOS. */
  subtotal: number;
  /** En PESOS. */
  iva: number;
  /** Puntos base: 1600 = 16 %. */
  tasa_iva: number;
  fecha_maxima_pago: string | null;
  urgente: boolean;
  estado: EstadoOrden;
  nota_contador: string | null;
  movimiento_id: string | null;
  creado_at: string;
  /** La última vez que cambió: al cancelarse, cuándo se canceló. */
  actualizado_at?: string | null;
  pagada_at: string | null;
}

export interface EventoOrden {
  id: string;
  que: 'creada' | 'devuelta' | 'corregida' | 'pagada' | 'rechazada' | 'contador' | 'nominas' | 'cancelada';
  quien_nombre: string | null;
  nota: string | null;
  ts: string;
}

export interface ArchivoOrden {
  id: string; nombre: string; mime: string | null; bytes: number | null;
}

/** Contrato 0.67.0 · Lo que hace falta para pagarle al proveedor, en la
 *  orden misma (Mike, 5-oct-2026: «ahí mismo en la orden (desde dash)
 *  aparezcan los datos bancarios o de pago del proveedor para hacer ese
 *  pago»). `null` si la orden sólo trae el nombre escrito a mano. Las
 *  cuentas son las del proveedor (alias, CLABE, banco, beneficiario). */
export interface CuentaDeProveedor {
  id: string; alias: string; clabe: string; banco: string | null; beneficiario: string | null; notas: string | null;
}
export interface ProveedorDePago {
  id: string; nombre: string; rfc: string | null; correo: string | null; telefono: string | null;
  terminos_pago: string | null; cuentas: CuentaDeProveedor[];
}

/** Contrato 0.92.0 · A quién y a qué cuenta se le paga un REEMBOLSO, tal como
 *  quedó copiado en la orden al pedirla (Mike, 10-oct-2026: un reembolso se
 *  paga sólo a quien lo pidió; «esa info de cuenta bancaria cuando se va a
 *  pagar el reembolso debe aparecer para poder ingresarla en el sistema
 *  bancario o copiarla»). `null` en una compra. `clabe` null sólo en un
 *  reembolso pedido antes de que supply101 exigiera la cuenta. */
export interface ReembolsoA {
  nombre: string | null; correo: string | null;
  clabe: string | null; banco: string | null; beneficiario: string | null;
  /** 0.98.0 · `orden`: la copiada al pedirlo; `roster`: la orden no traía
   *  cuenta y la API la toma del expediente del trabajador en roster. */
  origen?: "orden" | "roster";
  /** 0.99.0 · Si su expediente de roster tiene los datos bancarios firmados y
   *  la carátula (sólo si tiene cuenta en roster). */
  firmada?: boolean;
  caratula?: boolean;
}

/** Contrato 0.92.0 · La cuenta a la que se me reembolsa: una por persona,
 *  la da la primera vez que pide un reembolso. */
export interface CuentaDeReembolso {
  clabe: string; banco: string | null; beneficiario: string | null; actualizado_at: string;
  /** 0.98.0 · `roster` (el expediente del trabajador manda) o `propia`.
   *  Desde 0.99.0 siempre es `roster`. */
  origen?: "roster" | "propia";
  firmada?: boolean;
  caratula?: boolean;
}

/** Una orden con su historia, sus papeles, su proveedor como se le paga
 *  (0.67.0) y, en un reembolso, a quién se le regresa el dinero (0.92.0). */
export interface OrdenCompleta {
  orden: Orden; eventos: EventoOrden[]; archivos: ArchivoOrden[]; proveedor: ProveedorDePago | null;
  reembolso_a: ReembolsoA | null;
}

/** 0.92.0 · ¿La CLABE cuadra? 18 dígitos y el último los verifica (pesos 3,
 *  7, 1): la misma regla que la API, para decirlo antes de mandar. */
export function clabeValida(clabe: string): boolean {
  const c = clabe.replace(/[\s-]/g, '');
  if (!/^\d{18}$/.test(c)) return false;
  const pesos = [3, 7, 1];
  let suma = 0;
  for (let i = 0; i < 17; i++) suma += (Number(c[i]) * pesos[i % 3]) % 10;
  return (10 - (suma % 10)) % 10 === Number(c[17]);
}

/** La CLABE en grupos que se leen (banco · plaza · cuenta · verificador). */
export function clabeLegible(clabe: string): string {
  const d = clabe.replace(/\D/g, '');
  if (d.length !== 18) return clabe;
  return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 17)} ${d.slice(17)}`;
}

/** Los datos de una cuenta para copiar y pegar al pagar (Mike, 16-dic-2026:
 *  «cuando le das copiar, quiero que copie el nombre de beneficiario, el banco
 *  y el número de cuenta/clabe»). Una línea por dato que exista; la CLABE en
 *  dígitos pelones para que al pegarla en el banco no estorben los espacios. */
export function textoDeCuentaBancaria(c: { beneficiario?: string | null; banco?: string | null; clabe: string }): string {
  return [
    c.beneficiario && `Beneficiario: ${c.beneficiario}`,
    c.banco && `Banco: ${c.banco}`,
    `CLABE: ${c.clabe.replace(/\D/g, '')}`,
  ].filter(Boolean).join('\n');
}

export interface Buzon {
  filas: Orden[];
  /** En PESOS. */
  total: number;
  vence_esta_semana: number;
  vencidas: number;
}

export interface Contador {
  usuario_id: string; correo: string; nombre: string;
  rol: string; personal_id: string | null; es_contador: boolean;
}

interface FilaOrden extends Omit<Orden, 'monto' | 'subtotal' | 'iva'> {
  monto: number; subtotal: number; iva: number;
}

const base = () => `/orgs/${org()}/ordenes`;

/** Centavos → pesos, en los tres campos de dinero de una orden. */
const orden = (f: FilaOrden): Orden => ({
  ...f,
  monto: aPesos(f.monto),
  subtotal: aPesos(f.subtotal),
  iva: aPesos(f.iva),
});

/* ─────────────── lo que ve quien pide ─────────────── */

export async function listMisOrdenes(): Promise<Orden[]> {
  const r = await pedir<{ filas: FilaOrden[] }>(base());
  return r.filas.map(orden);
}

export interface OrdenInput {
  /** Sin él, es compra. */
  tipo?: TipoOrden;
  proveedor_id?: string | null;
  proveedor_nombre?: string | null;
  proyecto_id?: string | null;
  partida_id?: string | null;
  concepto: string;
  /** En PESOS, tal como lo teclea la persona. */
  monto: number | string;
  con_factura?: boolean;
  /** En PESOS. Sólo si se editó el desglose que propone la pantalla. */
  subtotal?: number | string;
  iva?: number | string;
  tasa_iva?: number;
  fecha_maxima_pago?: string | null;
  urgente?: boolean;
  /** 0.92.0 · Sólo en un reembolso: la cuenta a la que se me paga. Sin ella
   *  la API usa la que ya tengo guardada; sin ninguna, contesta 400
   *  `falta_cuenta_reembolso`. */
  cuenta?: { clabe: string; banco?: string | null; beneficiario?: string | null } | null;
}

export async function crearOrden(d: OrdenInput): Promise<Orden> {
  const cuerpo: Record<string, unknown> = {
    tipo: d.tipo ?? 'compra',
    proveedor_id: d.proveedor_id ?? null,
    proveedor_nombre: d.proveedor_nombre ?? null,
    proyecto_id: d.proyecto_id || null,
    partida_id: d.partida_id || null,
    concepto: d.concepto,
    monto: aCentavos(d.monto),
    con_factura: !!d.con_factura,
    fecha_maxima_pago: d.fecha_maxima_pago || null,
    urgente: !!d.urgente,
  };
  // El desglose sólo se manda si la persona lo tocó: si no, lo calcula la
  // suite, y así hay una sola fórmula en toda la plataforma.
  if (d.subtotal !== undefined && d.iva !== undefined) {
    cuerpo.subtotal = aCentavos(d.subtotal);
    cuerpo.iva = aCentavos(d.iva);
  }
  if (d.tasa_iva !== undefined) cuerpo.tasa_iva = d.tasa_iva;
  if (d.cuenta && (d.tipo ?? 'compra') === 'reembolso') cuerpo.cuenta = d.cuenta;
  return orden(await pedir<FilaOrden>(base(), { method: 'POST', body: cuerpo }));
}

export async function verOrden(id: string): Promise<OrdenCompleta> {
  const r = await pedir<{ orden: FilaOrden; eventos: EventoOrden[]; archivos: ArchivoOrden[]; proveedor?: ProveedorDePago | null; reembolso_a?: ReembolsoA | null }>(`${base()}/${id}`);
  // Una API anterior a 0.67.0 no manda `proveedor`, y una anterior a 0.92.0
  // no manda `reembolso_a`: se toman como «no hay».
  return { ...r, orden: orden(r.orden), proveedor: r.proveedor ?? null, reembolso_a: r.reembolso_a ?? null };
}

/** 0.99.0 · Registrar la cuenta a la que se ME reembolsa, firmada (Mike,
 *  14-oct-2026: «ya solo vive en roster la cuenta bancaria ligada al usuario
 *  y también con la firma»). Va a mi expediente de roster con la hoja firmada
 *  como «Datos bancarios firmados»; la carátula queda pendiente allá. La
 *  CLABE se revisa en la API: si no cuadra, 400 `datos_invalidos` con
 *  `errores.clabe`. El `PUT` de antes ya contesta 409 `firma_requerida`. */
export async function registrarCuentaFirmada(
  d: { clabe: string; banco: string; beneficiario: string },
  firma: Blob,
): Promise<CuentaDeReembolso> {
  const forma = new FormData();
  forma.set('clabe', d.clabe);
  forma.set('banco', d.banco);
  forma.set('beneficiario', d.beneficiario);
  forma.set('firma', new File([firma], 'datos-bancarios-firmados.png', { type: 'image/png' }));
  const r = await pedir<{ cuenta: CuentaDeReembolso }>(`${base()}/cuenta-reembolso`, { method: 'POST', body: forma });
  return r.cuenta;
}

/** 0.56.1 · La orden que dejó ese egreso: desde el movimiento se llega a
 *  la orden con su historia y sus papeles. 404 si el movimiento no viene de
 *  una orden. */
export async function getOrdenDeMovimiento(movimiento_id: string): Promise<{ orden: Orden; eventos: EventoOrden[]; archivos: ArchivoOrden[] }> {
  const r = await pedir<{ orden: FilaOrden; eventos: EventoOrden[]; archivos: ArchivoOrden[] }>(`${base()}/de-movimiento/${encodeURIComponent(movimiento_id)}`);
  return { ...r, orden: orden(r.orden) };
}

/** Corregir una devuelta. Vuelve al buzón con el mismo folio. */
export async function corregirOrden(id: string, d: Partial<OrdenInput>): Promise<Orden> {
  const cuerpo: Record<string, unknown> = {};
  if (d.concepto !== undefined) cuerpo.concepto = d.concepto;
  if (d.monto !== undefined) cuerpo.monto = aCentavos(d.monto);
  if (d.con_factura !== undefined) cuerpo.con_factura = d.con_factura;
  if (d.subtotal !== undefined && d.iva !== undefined) {
    cuerpo.subtotal = aCentavos(d.subtotal);
    cuerpo.iva = aCentavos(d.iva);
  }
  for (const k of ['proveedor_id', 'proveedor_nombre', 'proyecto_id', 'partida_id', 'fecha_maxima_pago', 'urgente'] as const) {
    if (d[k] !== undefined) cuerpo[k] = d[k];
  }
  return orden(await pedir<FilaOrden>(`${base()}/${id}`, { method: 'PATCH', body: cuerpo }));
}

/* ─────────────── lo que ve quien paga ─────────────── */

/** Con `tipo`, una sola pestaña (compras o reembolsos) con SUS totales: la
 *  cifra de arriba tiene que ser la suma de los renglones de abajo, y en la
 *  pestaña de reembolsos esos renglones son sólo los reembolsos. */
export async function getBuzon(tipo?: TipoOrden | null): Promise<Buzon> {
  const q = new URLSearchParams();
  if (tipo) q.set('tipo', tipo);
  const qs = q.toString();
  const r = await pedir<{ filas: FilaOrden[]; total: number; vence_esta_semana: number; vencidas: number }>(
    `${base()}/buzon${qs ? `?${qs}` : ''}`,
  );
  return {
    filas: r.filas.map(orden),
    total: aPesos(r.total),
    vence_esta_semana: aPesos(r.vence_esta_semana),
    vencidas: r.vencidas,
  };
}

/** El historial de lo pagado (contrato 0.59.0). Mike, 1-oct-2026: «quiero
 *  ver en la pantalla de compras un historial completo de las órdenes de
 *  compra ya pagadas». La más reciente arriba; lo lee quien paga, como el
 *  buzón. `total` en PESOS: la suma de lo que se lista. */
export async function listOrdenesPagadas(tipo?: TipoOrden | null): Promise<{ filas: Orden[]; total: number }> {
  const q = new URLSearchParams();
  if (tipo) q.set('tipo', tipo);
  const qs = q.toString();
  const r = await pedir<{ filas: FilaOrden[]; total: number }>(`${base()}/pagadas${qs ? `?${qs}` : ''}`);
  return { filas: r.filas.map(orden), total: aPesos(r.total) };
}

/** Lo que hay en el buzón, en dos cifras (0.47.0), EN PESOS. Para el inicio:
 *  Mike pidió «el total de reembolsos pendientes en la pantalla inicial junto
 *  con los otros totales», y que reste del capital de la empresa. Lo lee
 *  quien ve dinero aunque no pague; los renglones siguen siendo del buzón. */
export interface ResumenOrdenes {
  compras: { total: number; cuantas: number };
  reembolsos: { total: number; cuantas: number };
}

export async function getResumenOrdenes(): Promise<ResumenOrdenes> {
  const r = await pedir<ResumenOrdenes>(`${base()}/resumen`);
  return {
    compras: { total: aPesos(r.compras.total), cuantas: r.compras.cuantas },
    reembolsos: { total: aPesos(r.reembolsos.total), cuantas: r.reembolsos.cuantas },
  };
}

/** Qué puede hacer quien pregunta (0.47.0). En dash101 casi siempre puede
 *  comprar; la excepción vive en supply101, donde quien no trae la llave de
 *  compras entra sólo a reembolsos. Se pinta lo que diga el servidor. */
export const getPermisosOrdenes = () =>
  pedir<{ puede_comprar: boolean; puede_pagar: boolean; cuenta_reembolso?: CuentaDeReembolso | null }>(`${base()}/permisos`);

export async function pagarOrden(id: string, d: { cuenta_id: string; fecha?: string; nota?: string }) {
  const r = await pedir<{ orden: FilaOrden; movimiento: { id: string; monto: number }; correo: { enviado: boolean; motivo?: string; para?: string } }>(
    `${base()}/${id}/pagar`, { method: 'POST', body: d },
  );
  return { ...r, orden: orden(r.orden) };
}

export const devolverOrden = (id: string, nota: string) =>
  pedir<{ orden: FilaOrden }>(`${base()}/${id}/devolver`, { method: 'POST', body: { nota } }).then((r) => orden(r.orden));

export const rechazarOrden = (id: string, nota: string) =>
  pedir<{ orden: FilaOrden }>(`${base()}/${id}/rechazar`, { method: 'POST', body: { nota } }).then((r) => orden(r.orden));

/** Contrato 0.86.0 · Quien la pidió la cancela (sólo en el buzón o
 *  devuelta; el servidor lo revisa). El botón vive en supply101; aquí está
 *  para las pruebas y para quien lo necesite después. */
export const cancelarOrden = (id: string, nota?: string) =>
  pedir<FilaOrden>(`${base()}/${id}/cancelar`, { method: 'POST', body: nota ? { nota } : {} }).then(orden);

/* ─────────────── quién puede pagar ─────────────── */

export async function listContadores(): Promise<Contador[]> {
  const r = await pedir<{ filas: Contador[] }>(`${base()}/contadores`);
  return r.filas;
}

export const marcarContador = (usuario_id: string, valor: boolean) =>
  pedir<{ id: string; es_contador: boolean }>(`${base()}/contadores`, { method: 'POST', body: { usuario_id, valor } });

/* ─────────────── el desglose, para pintarlo antes de guardar ───────────────
 * La misma fórmula que la suite: se parte del TOTAL hacia atrás y el IVA es
 * la resta, nunca otra multiplicación. Así `subtotal + iva` da el total
 * exacto y la pantalla enseña lo mismo que se va a guardar. */
export function desglosar(montoPesos: number | string, tasaBase = 1600): { subtotal: number; iva: number } {
  const total = aCentavos(montoPesos);
  const subtotal = Math.round((total * 10000) / (10000 + tasaBase));
  return { subtotal: aPesos(subtotal), iva: aPesos(total - subtotal) };
}

/** ¿Ya venció? Se compara por día, no por hora: una orden que vence hoy no
 *  está vencida a las nueve de la mañana. */
export const vencida = (o: Orden, hoy = new Date().toISOString().slice(0, 10)) =>
  !!o.fecha_maxima_pago && o.fecha_maxima_pago < hoy && o.estado === 'en_buzon';

export const ESTADO_ORDEN: Record<EstadoOrden, string> = {
  en_buzon: 'En el buzón',
  devuelta: 'Devuelta para corregir',
  pagada: 'Pagada',
  rechazada: 'Rechazada',
  cancelada: 'Cancelada',
};

/* ─────────────── las partidas de un proyecto ───────────────
 * La pantalla necesita el `id` de cada partida para ligarle la orden, y el
 * tipo `PartidaProyecto` de la app no lo trae (nació de Firestore, donde las
 * partidas eran un arreglo dentro del proyecto). Así que se leen crudas de la
 * API, con su id, y se pasan a pesos aquí. */

export interface PartidaDeProyecto {
  id: string;
  proveedor_id: string | null;
  proveedor_nombre: string | null;
  concepto: string | null;
  /** En PESOS. */
  monto_acordado: number;
  /** En PESOS. */
  monto_pagado: number;
  estado: 'pendiente' | 'parcial' | 'pagado';
}

export async function listPartidasDe(proyecto_id: string): Promise<PartidaDeProyecto[]> {
  const filas = await listar<{
    id: string; proveedor_id: string | null; proveedor_nombre: string | null; concepto: string | null;
    monto_acordado: number; monto_pagado: number; estado: 'pendiente' | 'parcial' | 'pagado';
  }>('partidas', { proyecto_id });
  return filas.map((f) => ({
    ...f,
    monto_acordado: aPesos(f.monto_acordado),
    monto_pagado: aPesos(f.monto_pagado),
  }));
}

/* ─────────────── la cotización y el comprobante ───────────────
 * Cuelgan de `archivos`, la tabla que ya existe: no se inventa otra.
 *
 * La subida es multipart, y antes armaba su propio `fetch` a un lado de
 * `pedir`. En el navegador funcionaba de casualidad —la cookie la pone el
 * navegador— pero fuera de él no hay galletero, así que la sesión no viajaba
 * y la API contestaba `sin_sesion`: la subida era el único camino de dash101
 * que no se podía medir desde una prueba. Ahora va por `pedir` como todo lo
 * demás, que sabe mandar una forma sin pisarle el `Content-Type`. */

export async function subirArchivo(de_tabla: string, de_id: string, archivo: File): Promise<ArchivoOrden> {
  const forma = new FormData();
  forma.set('archivo', archivo);
  forma.set('de_tabla', de_tabla);
  forma.set('de_id', de_id);
  return pedir<ArchivoOrden>(`/orgs/${org()}/archivos`, { method: 'POST', body: forma });
}

/** Para pintarlo en un `<img>` o abrirlo en otra pestaña. Va por el mismo
 *  origen, así que la cookie de sesión viaja sola. */
export const urlArchivo = (id: string) => `${apiBase()}/orgs/${org()}/archivos/${id}`;

/** Lo que ya está colgado de un renglón (un movimiento, una orden). Hasta el
 *  1-oct-2026 un comprobante de movimiento sólo se veía desde su orden; al
 *  corregir un movimiento no había manera de saber qué traía. */
export async function archivosDe(de_tabla: string, de_id: string): Promise<ArchivoOrden[]> {
  return listar<ArchivoOrden>('archivos', { de_tabla, de_id });
}
