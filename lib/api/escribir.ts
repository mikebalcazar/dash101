/* Escritura en `suite101-api`, con la misma firma que los módulos de `lib/`.
 *
 * Es la segunda mitad de la fase 3. Cada función recibe lo mismo que recibía
 * su gemela de Firestore —pesos con decimales, `Date`— y lo traduce a lo que
 * la API guarda: centavos enteros y días `AAAA-MM-DD`. Lo que en Firestore era
 * caché (`saldo_actual`, `cobrado`, `compromiso_total`, `monto_pagado`…) aquí
 * no se manda: la API lo recalcula sola después de cada escritura y, si se le
 * manda, contesta `403 campo_no_permitido`.
 *
 * Tres reglas que no estaban en Firestore y aquí sí:
 *
 *   1. **El precio de venta es la suma de los ítems.** En la suite lo que se
 *      vende son ítems (`items`), y `proyectos.precio_venta` es un caché. Un
 *      proyecto capturado con precio y sin productos se guarda como UN ítem
 *      con el nombre del proyecto y ese monto: es la misma venta, dicha como
 *      la suite la dice. Con productos, el precio es su suma y lo que diga el
 *      campo «precio» se ignora (la pantalla ya avisa «≠ precio venta»).
 *   2. **Un ítem no se borra: se cancela.** Quitar un producto del proyecto lo
 *      deja en `estado: 'cancelado'`; la lectura ya no lo enseña y la API no
 *      lo suma.
 *   3. **Lo que tiene filas colgando no se borra.** Las llaves foráneas del
 *      OrgDB se aplican: un proyecto con movimientos, un cliente con ítems,
 *      una cuenta con movimientos contestan `409 en_uso`. Aquí se convierte en
 *      un mensaje que la pantalla puede enseñar tal cual. */

import * as A from './adaptar';
import { ErrorApi, listar, listarCompleto, obtener, pedir } from './cliente';
import { org } from '../fuente';
import { formatMontoExact } from '../format';
import type { CuentaInput } from '../cuentas';
import type { ClienteInput } from '../clientes';
import type { ProveedorInput } from '../proveedores';
import type { ProyectoInput, PartidaProyectoInput, ItemProyectoInput } from '../proyectos';
import type { MovimientoInput } from '../movimientos';
import type { OpexInput } from '../opex';
import type { EstadoProyecto } from '@/types/schema';

/* ─────────────── lo básico ─────────────── */

const ruta = (tabla: string, id?: string) => `/orgs/${org()}/${tabla}${id ? '/' + encodeURIComponent(id) : ''}`;

/** Quita las llaves `undefined`: un PATCH manda solo lo que cambia. */
function limpio(datos: Record<string, unknown>): Record<string, unknown> {
  const r: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(datos)) if (v !== undefined) r[k] = v;
  return r;
}

const QUE: Record<string, string> = {
  cuentas: 'la cuenta', clientes: 'el cliente', proveedores: 'el proveedor',
  proyectos: 'el proyecto', items: 'el producto', partidas: 'la partida', movimientos: 'el movimiento', opex: 'el gasto fijo',
};

/** Los errores de la API, dichos como la pantalla los puede enseñar. */
function enClaro(e: unknown, tabla: string): never {
  if (e instanceof ErrorApi) {
    const d = (e.detalle ?? {}) as Record<string, unknown>;
    switch (e.error) {
      case 'en_uso':
        throw new Error(`No se puede borrar ${QUE[tabla] ?? tabla}: hay movimientos, productos o proyectos que dependen de él. Quítalos o cancélalos primero.`);
      case 'no_encontrado':
        throw new Error(`No se encontró ${QUE[tabla] ?? tabla}.`);
      case 'sin_permiso':
        throw new Error(`No tienes permiso para esto${d.motivo ? `: ${String(d.motivo)}` : '.'}`);
      case 'campo_no_permitido':
        throw new Error(`La API no deja escribir ${String((d.campos as string[])?.join(', '))} en ${tabla}.`);
      case 'dinero_no_entero':
        throw new Error(`Monto inválido en ${String(d.campo)}: ${String(d.recibido)}.`);
      case 'datos_invalidos': {
        // La API contesta con palabras por campo (`errores`): se enseñan tal cual.
        const porCampo = d.errores && typeof d.errores === 'object' ? Object.values(d.errores as Record<string, string>).join(' ') : '';
        if (porCampo) throw new Error(porCampo);
        throw new Error(`Faltan datos${d.falta ? `: ${String(Array.isArray(d.falta) ? d.falta.join(', ') : d.falta)}` : ''}${d.pin ? `: ${String(d.pin)}` : ''}.`);
      }
      case 'sin_sesion':
        throw new Error('La sesión terminó. Vuelve a entrar.');
    }
  }
  throw e;
}

async function crear<T extends { id: string }>(tabla: string, datos: Record<string, unknown>): Promise<T> {
  try {
    return await pedir<T>(ruta(tabla), { method: 'POST', body: limpio(datos) });
  } catch (e) {
    return enClaro(e, tabla);
  }
}

async function cambiar<T>(tabla: string, id: string, datos: Record<string, unknown>): Promise<T> {
  try {
    return await pedir<T>(ruta(tabla, id), { method: 'PATCH', body: limpio(datos) });
  } catch (e) {
    return enClaro(e, tabla);
  }
}

async function borrar(tabla: string, id: string): Promise<void> {
  try {
    await pedir(ruta(tabla, id), { method: 'DELETE' });
  } catch (e) {
    enClaro(e, tabla);
  }
}

const dia = (d: Date | null | undefined): string | null => (d ? A.aDia(d) : null);
const oNulo = (s: string | null | undefined): string | null => (s === undefined || s === null || s === '' ? null : s);

/* Cada fila cuelga de LA EMPRESA, que es una (contrato 0.63.0): la API lo
 * resuelve sola y aquí no se manda de cuál. */

/* ─────────────── cuentas ─────────────── */

/** `numero` no existe en la suite; se acepta y no se guarda. */
export async function createCuenta(_uid: string, d: CuentaInput): Promise<string> {
  const f = await crear<A.FilaCuenta>('cuentas', {
    nombre: d.nombre, tipo: d.tipo, banco: oNulo(d.banco), moneda: d.moneda,
    saldo_inicial: A.aCentavos(d.saldo_inicial),
  });
  return f.id;
}

/** El SALDO INICIAL sí se puede corregir, desde el 20-sep. Estuvo prohibido
 *  hasta hoy, y la intención era buena —cambiarlo recalcula el saldo entero
 *  de la cuenta—, pero dejaba sin salida el caso más común de todos: el
 *  número con el que se abre una cuenta el primer día, tecleado por alguien
 *  que apenas está conociendo el sistema. Mike se topó con eso: $148,000 de
 *  prueba que no aparecían en ningún movimiento —porque no son un
 *  movimiento— y que no había manera de bajar sin borrar la cuenta.
 *
 *  No hace falta recalcular nada aquí: `saldo_actual` no se guarda, se suma
 *  al leer (`saldo_inicial` + ingresos − egresos). */
export async function updateCuenta(id: string, d: Partial<CuentaInput>): Promise<void> {
  await cambiar('cuentas', id, {
    nombre: d.nombre, tipo: d.tipo, banco: d.banco === undefined ? undefined : oNulo(d.banco), moneda: d.moneda,
    saldo_inicial: d.saldo_inicial === undefined ? undefined : A.aCentavos(d.saldo_inicial),
  });
}

export async function deleteCuenta(id: string): Promise<void> {
  await borrar('cuentas', id);
}

/* ─────────────── clientes ─────────────── */

export async function createCliente(_uid: string, d: ClienteInput): Promise<string> {
  const f = await crear<A.FilaCliente>('clientes', {
    nombre: d.nombre, correo: oNulo(d.email), telefono: oNulo(d.telefono), rfc: oNulo(d.rfc), notas: oNulo(d.notas),
  });
  return f.id;
}

/** Juntar dos clientes en uno (contrato 0.23.0). `queda` se queda con todo y
 *  `seVa` desaparece: sus proyectos, ítems, cotizaciones y movimientos pasan
 *  al primero, y lo que a éste le falte —correo, teléfono, RFC, notas, el
 *  acceso al portal— se lo hereda. No se deshace, y la API sólo se lo deja
 *  hacer al dueño y a la administración. */
export async function fusionarClientes(queda: string, seVa: string): Promise<{ movidos: Record<string, number> }> {
  try {
    const r = await pedir<{ movidos: Record<string, number> }>(`${ruta('clientes', queda)}/fusionar`, {
      method: 'POST',
      body: { se_va_id: seVa },
    });
    return r;
  } catch (e) {
    return enClaro(e, 'clientes');
  }
}

/** Juntar dos proyectos en uno (contrato 0.52.0). `queda` se queda con todo y
 *  `seVa` desaparece: ítems (con su partida), partidas, movimientos, órdenes,
 *  cotizaciones, archivos y su obra de quell si el que se queda no tenía.
 *  Con `seco` sólo cuenta. No se deshace, y la API sólo se lo deja hacer al
 *  dueño y a la administración. */
export type FusionDeProyectos = {
  seco: boolean;
  se_va: { id: string; nombre: string };
  movidos: Record<string, number>;
  obra_suelta: boolean;
};
export async function fusionarProyectos(queda: string, seVa: string, seco = false): Promise<FusionDeProyectos> {
  try {
    return await pedir<FusionDeProyectos>(`${ruta('proyectos', queda)}/fusionar`, {
      method: 'POST',
      body: { se_va_id: seVa, seco },
    });
  } catch (e) {
    return enClaro(e, 'proyectos');
  }
}

export async function updateCliente(id: string, d: Partial<ClienteInput>): Promise<void> {
  await cambiar('clientes', id, {
    nombre: d.nombre,
    correo: d.email === undefined ? undefined : oNulo(d.email),
    telefono: d.telefono === undefined ? undefined : oNulo(d.telefono),
    rfc: d.rfc === undefined ? undefined : oNulo(d.rfc),
    notas: d.notas === undefined ? undefined : oNulo(d.notas),
  });
}

export async function deleteCliente(id: string): Promise<void> {
  await borrar('clientes', id);
}

/** POST /clientes/:id/acceso: la API crea (o encuentra) al usuario, le pone el
 *  PIN y prende el acceso. Volver a llamarlo con otro PIN lo cambia. */
export async function darAccesoPortal(clienteId: string, correo: string, pin: string): Promise<{ usuario_id: string; correo: string }> {
  try {
    return await pedir<{ usuario_id: string; correo: string }>(ruta('clientes', clienteId) + '/acceso', { method: 'POST', body: { correo, pin } });
  } catch (e) {
    return enClaro(e, 'clientes');
  }
}

/** DELETE /clientes/:id/acceso: apaga el acceso; el usuario y su PIN se quedan
 *  para poder reactivar. */
export async function quitarAccesoPortal(clienteId: string): Promise<void> {
  try {
    await pedir(ruta('clientes', clienteId) + '/acceso', { method: 'DELETE' });
  } catch (e) {
    enClaro(e, 'clientes');
  }
}

/* ─────────────── proveedores ─────────────── */

export async function createProveedor(_uid: string, d: ProveedorInput): Promise<string> {
  const f = await crear<A.FilaProveedor>('proveedores', {
    nombre: d.nombre, rfc: oNulo(d.rfc), tipo: d.tipo ?? 'materiales', categoria: oNulo(d.categoria), correo: oNulo(d.email), telefono: oNulo(d.telefono),
    terminos_pago: oNulo(d.terminos_pago_default), notas: oNulo(d.notas),
  });
  return f.id;
}

export async function updateProveedor(id: string, d: Partial<ProveedorInput>): Promise<void> {
  const o = (v: string | undefined) => (v === undefined ? undefined : oNulo(v));
  await cambiar('proveedores', id, {
    nombre: d.nombre, rfc: o(d.rfc), tipo: d.tipo, categoria: o(d.categoria), correo: o(d.email), telefono: o(d.telefono),
    terminos_pago: o(d.terminos_pago_default), notas: o(d.notas),
  });
}

export async function deleteProveedor(id: string): Promise<void> {
  await borrar('proveedores', id);
}

/* ─────────────── proyectos, con sus ítems y sus partidas ─────────────── */

/** Cuántas piezas iguales. Uno cuando no se dice, y nunca cero ni fracción:
 *  media puerta no existe, y cero dejaría la cuenta de «sin ubicar» en
 *  negativo del lado de quell101. */
const cantidadDe = (p: ItemProyectoInput): number =>
  p.cantidad && p.cantidad > 0 ? Math.trunc(p.cantidad) : 1;

function filaPartida(p: PartidaProyectoInput, proyectoId: string): Record<string, unknown> {
  return {
    proyecto_id: proyectoId, proveedor_id: oNulo(p.proveedor_id), proveedor_nombre: oNulo(p.proveedor_nombre),
    concepto: oNulo(p.concepto), monto_acordado: A.aCentavos(p.monto_acordado),
  };
}

/* DASH101 NO GENERA ÍTEMS (Mike, 2-oct-2026, con botones: «dash sólo lee»).
 *
 * «ítems se pueden generar en 2 lugares: quell, quote. dash únicamente los
 * lee y puede sacarlos o meterlos al alcance, pero generarlos sólo quote y
 * quell». Un ítem nace como requerimiento en la obra (quell101) o como
 * renglón de una cotización aprobada (quote101). Aquí sólo se EDITAN los que
 * ya existen —nombre, cantidad, precio, descripción, partida, entrega— y se
 * sacan del alcance al quitarlos de la lista.
 *
 * Se fue con esto la «regla 1» (precio sin ítems = un ítem con el nombre del
 * proyecto): un precio de venta capturado aquí ya no fabrica nada; el precio
 * del proyecto es la suma de sus ítems vendidos, y se mueve desde quell o
 * quote. */
export const DASH_NO_GENERA_ITEMS = 'dash101 no genera ítems: un ítem se levanta como requerimiento en quell101 o se cotiza y aprueba en quote101.';

export async function createProyecto(_uid: string, d: ProyectoInput): Promise<string> {
  const f = await crear<A.FilaProyecto>('proyectos', {
    cliente_id: d.cliente_id, nombre: d.nombre, descripcion: oNulo(d.descripcion), estado: d.estado,
    fecha_inicio: dia(d.fecha_inicio), fecha_fin_estimada: dia(d.fecha_fin_estimada),
  });
  // Ni `items` ni `precio_venta` crean nada: ver DASH_NO_GENERA_ITEMS.
  for (const p of d.partidas) await crear('partidas', filaPartida(p, f.id));
  return f.id;
}

export async function updateProyecto(
  id: string,
  d: {
    nombre?: string; descripcion?: string; precio_venta?: number; partidas?: PartidaProyectoInput[];
    items?: ItemProyectoInput[]; estado?: EstadoProyecto; fecha_inicio?: Date; fecha_fin_estimada?: Date | null;
    /** Contrato 0.39.0. No mueven un peso: dicen cómo se LEE `precio_venta`
     *  al armar el estado de cuenta. */
    tasa_iva?: number; iva_incluido?: boolean;
  },
): Promise<void> {
  const actual = await obtener<A.FilaProyecto>('proyectos', id);
  if (!actual) throw new Error('Proyecto no encontrado');
  /* Todo o nada, ANTES de tocar la base: un renglón sin id es un ítem que
   * dash101 no puede fabricar (DASH_NO_GENERA_ITEMS). Se rechaza completo
   * para no dejar ni el proyecto ni la lista guardados a medias. */
  if (d.items?.some((p) => !p.id)) throw new Error(DASH_NO_GENERA_ITEMS);

  await cambiar('proyectos', id, {
    nombre: d.nombre, descripcion: d.descripcion === undefined ? undefined : oNulo(d.descripcion), estado: d.estado,
    fecha_inicio: d.fecha_inicio === undefined ? undefined : dia(d.fecha_inicio),
    fecha_fin_estimada: d.fecha_fin_estimada === undefined ? undefined : dia(d.fecha_fin_estimada),
    tasa_iva: d.tasa_iva,
    iva_incluido: d.iva_incluido === undefined ? undefined : d.iva_incluido ? 1 : 0,
  });

  /* Ítems: por id. Los que vienen con id se actualizan, los que ya no
   * vienen se sacan del alcance. Un renglón SIN id se rechaza: dash101 no
   * genera ítems (DASH_NO_GENERA_ITEMS, 2-oct).
   *
   * TRES COSAS QUE SE APRENDIERON A GOLPES (Mike lo reportó tres veces el
   * 20-sep: «sigue agregando todo lo que aparece en la lista de ítems; no hay
   * forma de quitar/eliminar ítems»):
   *
   * 1. LA LISTA SE PIDE SÓLO DE LOS VIVOS. La API tope cada lista en 500
   *    filas, ordenadas por fecha de creación. Un proyecto al que se le
   *    editan los ítems varias veces va dejando cancelados, y el día que
   *    cancelados + vivos pasan de 500, los vivos RECIENTES se caen del tope:
   *    sus ids ya no aparecen aquí, la rama de abajo los toma por nuevos y
   *    los CREA otra vez. Eso es exactamente lo que se veía: cada guardado
   *    agregaba copias y nada se podía quitar. Pidiendo `estado=vendido` los
   *    cancelados no ocupan lugar en el tope.
   *
   * 2. UN ID QUE LA PANTALLA MANDA NUNCA SE CONVIERTE EN UNA COPIA. Si trae
   *    id pero no está en la lista, se ACTUALIZA (se revive); desde el 2-oct
   *    ya ni siquiera hay rama que cree: si la API dice que no existe, truena
   *    y se dice.
   *
   * 3. LO QUE SE QUITA SE SIGUE CANCELANDO, y está bien que así sea: la API
   *    contesta 403 `items_nunca_se_borran` a propósito, porque un ítem
   *    borrado deja el historial y el saldo sin cuadrar y nadie sabría por
   *    qué. Lo que estaba mal no era cancelar: era CONTAR los cancelados
   *    contra el tope de 500 (punto 1) y tomar por nuevo un id que no salía
   *    en esa lista (punto 2). */
  /* `listarCompleto`, no `listar`: si de los vivos llegaran sólo los
   * primeros 500, los que se quedaran fuera no aparecerían en `porId`, la
   * pantalla los mandaría con id y —por el punto 2— se intentaría
   * actualizarlos uno por uno. Funcionaría, pero el barrido de abajo
   * («los que ya no vienen se cancelan») no los vería, y un ítem quitado
   * seguiría vivo. Mejor tronar que guardar a medias. */
  const vivos = await listarCompleto<A.FilaItem>('items', { proyecto_id: id, estado: 'vendido' });
  if (d.items !== undefined) {
    const quiere = d.items;   // ya revisados arriba: todos traen id
    const porId = new Map(vivos.map((i) => [i.id, i]));
    const quedan = new Set<string>();
    for (const p of quiere) {
      const campos = {
        nombre: p.nombre, descripcion: oNulo(p.descripcion), monto: A.aCentavos(p.monto),
        cantidad: cantidadDe(p), fecha_entrega: dia(p.fecha_entrega),
        // La partida sólo viaja si la pantalla la mandó: una pantalla que no
        // la conoce no debe borrarla al guardar la lista.
        ...(p.partida !== undefined ? { partida: p.partida.trim().slice(0, 80) } : {}),
      };
      quedan.add(p.id!);
      if (porId.has(p.id!)) { await cambiar('items', p.id!, campos); continue; }
      // Trae id pero no salió en la lista de vivos: lo sacaron del alcance
      // entre que se abrió la pantalla y se guardó. Se revive tal cual —es el
      // mismo ítem—; si de veras no existe, la API lo dice y no se inventa.
      await cambiar('items', p.id!, { ...campos, estado: 'vendido' });
    }
    for (const i of vivos) if (!quedan.has(i.id)) await cambiar('items', i.id, { estado: 'cancelado' });
  }

  /* Partidas: por proveedor, como lo hacía Firestore. La primera partida que
   * viene de un proveedor toma la primera fila de ese proveedor; las filas
   * que sobran se borran (sí se pueden: nada cuelga de una partida). */
  if (d.partidas !== undefined) {
    /* 0.73.0 · Las partidas que nacen de una fase del cronograma de quell101
     * (`tarea_id`) no son de esta pantalla: ni se emparejan ni se borran. La
     * API las rechazaría (409 del_cronograma), pero aquí ni se intenta. */
    const filas = (await listar<A.FilaPartida>('partidas', { proyecto_id: id })).filter((f) => !f.tarea_id);
    const porProveedor = new Map<string, A.FilaPartida[]>();
    for (const f of filas) {
      const k = f.proveedor_id ?? '';
      porProveedor.set(k, [...(porProveedor.get(k) ?? []), f]);
    }
    for (const p of d.partidas) {
      const fila = porProveedor.get(p.proveedor_id)?.shift();
      if (fila) {
        await cambiar('partidas', fila.id, { proveedor_nombre: oNulo(p.proveedor_nombre), concepto: oNulo(p.concepto), monto_acordado: A.aCentavos(p.monto_acordado) });
      } else {
        await crear('partidas', filaPartida(p, id));
      }
    }
    for (const sobran of porProveedor.values()) for (const f of sobran) await borrar('partidas', f.id);
  }
}

/** Regla 3: un proyecto con movimientos no se borra; se cierra. Sin ellos, sus
 *  partidas se van, sus ítems se cancelan y se sueltan, y el proyecto se va. */
export async function deleteProyecto(id: string): Promise<void> {
  const movs = await listar<A.FilaMovimiento>('movimientos', { proyecto_id: id });
  if (movs.length) {
    throw new Error(`Este proyecto tiene ${movs.length} movimiento${movs.length === 1 ? '' : 's'}: con la API no se borra un proyecto con movimientos. Cámbialo a «Cerrado».`);
  }
  for (const p of await listar<A.FilaPartida>('partidas', { proyecto_id: id })) await borrar('partidas', p.id);
  for (const i of await listar<A.FilaItem>('items', { proyecto_id: id })) await cambiar('items', i.id, { estado: 'cancelado', proyecto_id: null });
  await borrar('proyectos', id);
}

/* ─────────────── movimientos ─────────────── */

/** Los nombres denormalizados (`cuenta_nombre`, `proyecto_nombre`,
 *  `producto_nombre`) no se guardan: la lectura los arma. `producto_id` es
 *  `item_id`. Los cachés (saldo, cobrado, partidas) los recalcula la API. */
export async function createMovimiento(_uid: string, d: MovimientoInput): Promise<string> {
  const f = await crear<A.FilaMovimiento>('movimientos', {
    tipo: d.tipo, monto: A.aCentavos(d.monto), fecha: A.aDia(d.fecha), cuenta_id: d.cuenta_id,
    proyecto_id: oNulo(d.proyecto_id), item_id: oNulo(d.producto_id),
    contraparte_tipo: d.contraparte_tipo, contraparte_id: oNulo(d.contraparte_id), contraparte_nombre: oNulo(d.contraparte_nombre),
    transfer_id: oNulo(d.transfer_id), descripcion: oNulo(d.descripcion), categoria: oNulo(d.categoria),
    requiere_factura: d.requiere_factura === true,
  });
  return f.id;
}

/** Corregir un movimiento que se capturó mal.
 *
 *  Sólo se mandan los campos que vienen: lo que no se toca, no se pisa. Los
 *  saldos de la cuenta y los cachés del proyecto los recalcula la API sola al
 *  escribir, así que aquí no hay nada que cuadrar a mano.
 *
 *  DOS COSAS QUE NO SE PUEDEN CORREGIR DESDE AQUÍ, y las dos a propósito:
 *
 *  · Una pata de TRANSFERENCIA. Son dos movimientos que tienen que seguir
 *    siendo espejo; cambiarle el monto a uno solo deja las dos cuentas
 *    descuadradas y nadie se entera hasta el corte. Se borra —lo que se lleva
 *    las dos patas— y se vuelve a capturar.
 *  · El MONTO de un movimiento con DOS o más facturas, o que pase del total
 *    de la suya. Desde la API 0.117.0, con una factura el monto sí cambia y la
 *    liga y el IVA se mueven con él (Mike, 8-dic-2026: «deben ser $34,800
 *    como en la factura»); esa regla la cuida la API y aquí sólo se dice en
 *    palabras lo que contesta.
 *
 *  La transferencia se revisa también aquí y no nada más en la pantalla: una
 *  pantalla vieja en un teléfono que no se ha refrescado sigue mandando lo de
 *  antes. */
export async function updateMovimiento(id: string, d: Partial<MovimientoInput>): Promise<void> {
  const actual = await obtener<A.FilaMovimiento>('movimientos', id);
  if (!actual) throw new Error('Ese movimiento ya no existe.');
  if (actual.transfer_id) {
    throw new Error(
      'Esto es una transferencia entre cuentas: son dos movimientos espejo. ' +
      'Bórrala —se van las dos patas— y vuélvela a capturar.',
    );
  }
  try {
    await cambiar('movimientos', id, {
      tipo: d.tipo,
      monto: d.monto === undefined ? undefined : A.aCentavos(d.monto),
      fecha: d.fecha === undefined ? undefined : A.aDia(d.fecha),
      cuenta_id: d.cuenta_id,
      proyecto_id: d.proyecto_id === undefined ? undefined : oNulo(d.proyecto_id),
      item_id: d.producto_id === undefined ? undefined : oNulo(d.producto_id),
      contraparte_tipo: d.contraparte_tipo,
      contraparte_id: d.contraparte_id === undefined ? undefined : oNulo(d.contraparte_id),
      contraparte_nombre: d.contraparte_nombre === undefined ? undefined : oNulo(d.contraparte_nombre),
      descripcion: d.descripcion === undefined ? undefined : oNulo(d.descripcion),
      categoria: d.categoria === undefined ? undefined : oNulo(d.categoria),
      requiere_factura: d.requiere_factura,
    });
  } catch (e) {
    if (e instanceof ErrorApi && e.error === 'monto_pasa_la_factura') {
      const d2 = e.detalle as { maximo?: number; factura?: string } | undefined;
      throw new Error(`Con su factura ${d2?.factura ?? ''} este pago llega a lo más a ${formatMontoExact(A.aPesos(d2?.maximo ?? 0))}.`);
    }
    if (e instanceof ErrorApi && e.error === 'monto_con_varias_facturas') {
      const d2 = e.detalle as { facturas?: string[] } | undefined;
      throw new Error(`Este pago está repartido en varias facturas (${(d2?.facturas ?? []).join(', ')}): quita la que sobre desde el estado de cuenta del proyecto y vuelve.`);
    }
    if (e instanceof ErrorApi && e.error === 'desglose_no_cuadra') {
      throw new Error('Está marcado como facturado sin una factura ligada: el monto no se cambia aquí.');
    }
    throw e;
  }
}

/** Si es parte de una transferencia, se van los dos. */
export async function deleteMovimiento(id: string): Promise<void> {
  const m = await obtener<A.FilaMovimiento>('movimientos', id);
  if (!m) return;
  if (m.transfer_id) {
    const par = (await listar<A.FilaMovimiento>('movimientos')).filter((x) => x.transfer_id === m.transfer_id);
    for (const x of par) await borrar('movimientos', x.id);
  } else {
    await borrar('movimientos', id);
  }
}

/* ─────────────── opex ─────────────── */

/** `cuenta_nombre` y `descripcion` no se guardan: el nombre se arma al leer y
 *  la suite no tiene descripción de gasto fijo. */
export async function createOpex(_uid: string, d: OpexInput): Promise<string> {
  const f = await crear<A.FilaOpex>('opex', {
    nombre: d.nombre, tipo: d.tipo, monto: A.aCentavos(d.monto), moneda: d.moneda, frecuencia: d.frecuencia,
    dia_semana: d.dia_semana ?? null, dia_del_mes: d.dia_del_mes ?? null, fecha_inicio: A.aDia(d.fecha_inicio), fecha_fin: dia(d.fecha_fin),
    cuenta_id: oNulo(d.cuenta_id), categoria: oNulo(d.categoria), activo: d.activo,
  });
  return f.id;
}

export async function updateOpex(id: string, d: Partial<OpexInput>): Promise<void> {
  await cambiar('opex', id, {
    nombre: d.nombre, tipo: d.tipo, monto: d.monto === undefined ? undefined : A.aCentavos(d.monto), moneda: d.moneda, frecuencia: d.frecuencia,
    dia_semana: d.dia_semana, dia_del_mes: d.dia_del_mes,
    fecha_inicio: d.fecha_inicio === undefined ? undefined : A.aDia(d.fecha_inicio),
    fecha_fin: d.fecha_fin === undefined ? undefined : dia(d.fecha_fin),
    cuenta_id: d.cuenta_id === undefined ? undefined : oNulo(d.cuenta_id),
    categoria: d.categoria === undefined ? undefined : oNulo(d.categoria), activo: d.activo,
  });
}

export async function deleteOpex(id: string): Promise<void> {
  await borrar('opex', id);
}

/* ─────────────── anticipos por ítem (0.70.0) ─────────────── */

/** Repartir un pago entre ítems (Mike, 6-oct-2026: «a la hora de registrar un
 *  pago, se debe poder alocar cantidades a cada ítem»). Se reemplaza entero:
 *  lo que había de ese movimiento se quita y se escribe la lista nueva. La
 *  API valida cada renglón (ingreso, ítem del mismo proyecto, la suma no pasa
 *  del monto) y contesta con palabras si no cuadra. Se escribe de uno en uno
 *  y en orden: si la API rechaza uno, los anteriores ya quedaron y el error
 *  dice cuál fue; la pantalla lo enseña y la persona corrige. */
export async function ponerAnticipos(movimiento_id: string, lista: Array<{ item_id: string; monto: number }>): Promise<void> {
  const previos = await listar<A.FilaMovimientoItem>('movimiento_items', { movimiento_id });
  for (const p of previos) await borrar('movimiento_items', p.id);
  for (const a of lista) {
    if (!(a.monto > 0)) continue;
    await crear<A.FilaMovimientoItem>('movimiento_items', { movimiento_id, item_id: a.item_id, monto: A.aCentavos(a.monto) });
  }
}
