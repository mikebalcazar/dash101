"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { CATEGORIA_GASTO_GENERAL } from "@/types/schema";
import { useEmpresa } from "@/lib/empresa-context";
import { listCuentas } from "@/lib/cuentas";
import { listClientes, createCliente } from "@/lib/clientes";
import { listProveedores, createProveedor } from "@/lib/proveedores";
import { listProyectos, createProyecto } from "@/lib/proyectos";
import { anticiposDeMovimiento, createMovimiento, getMovimiento, ponerAnticipos, updateMovimiento, type MovimientoInput } from "@/lib/movimientos";
import type {
  Cuenta,
  Cliente,
  Proveedor,
  Proyecto,
  TipoMovimiento,
} from "@/types/schema";
import { formatMonto } from "@/lib/format";
import { crearCfdi, facturasDelPago, facturasSugeridas, ligarCfdi, type FacturaDeUnPago, type FacturaSugerida } from "@/lib/fiscal";
import { useLigarFactura } from "@/components/ligar-factura";
import { archivosDe, subirArchivo, urlArchivo, type ArchivoOrden } from "@/lib/ordenes";
import { aDia, delDia } from "@/lib/api/adaptar";
import { ACEPTA_COMPROBANTE, SoltarArchivo } from "@/components/soltar-archivo";
import { BotonVerItem } from "@/components/panel-item";
import {
  IconArrowLeft,
  IconArrowDownLeft,
  IconArrowUpRight,
  IconChevronDown,
  IconPlus,
  IconX,
} from "@tabler/icons-react";

type QuickCreate = null | "proyecto" | "cliente" | "proveedor";

/** La fecha de un movimiento, en el AAAA-MM-DD que pide un `input[type=date]`.
 *  Llega como Timestamp de Firestore o como Date, según la fuente. */
function aDiaLocal(f: unknown): string {
  const d = f && typeof (f as { toDate?: () => Date }).toDate === "function"
    ? (f as { toDate: () => Date }).toDate()
    : new Date(f as string | number | Date);
  /* `aDia` y no `toISOString()`: el Timestamp viene de `aTimestamp`, que
   * arma la medianoche de AQUÍ, y pasarlo por UTC le resta un día a quien
   * viva al este de Greenwich. En CDMX daba lo mismo por casualidad; la
   * casualidad no es una regla. */
  return Number.isNaN(d.getTime()) ? aDia(new Date()) : aDia(d);
}

/** El formulario de un movimiento, que sirve para capturar y para corregir.
 *
 *  Es UNA sola pantalla a propósito. Un formulario de captura y otro de
 *  corrección se ven iguales el día que se escriben y dejan de parecerse a
 *  los tres meses: uno gana un campo, el otro no, y la diferencia se
 *  descubre cuando alguien corrige algo y pierde un dato sin avisar.
 *
 *  Con `movimientoId` entra en modo corrección: carga lo que hay, lo
 *  prellena y guarda con `updateMovimiento`. */
const folioDe = (f: FacturaDeUnPago) => [f.serie, f.folio].filter(Boolean).join("-") || f.uuid.slice(0, 8);
/** Por qué el monto de un pago facturado no se cambia aquí. */
function avisoMontoFijo(ligadas: FacturaDeUnPago[] | null): string {
  if (ligadas === null) return "Leyendo la factura de este pago…";
  if (ligadas.length > 1) {
    return `Este pago está repartido en ${ligadas.length} facturas (${ligadas.map(folioDe).join(", ")}): el monto no se cambia aquí. ` +
      "Quita la liga que sobre desde el estado de cuenta del proyecto (pícale al pago) y vuelve.";
  }
  return "Está marcado como facturado sin una factura ligada: el monto no se cambia aquí. Lo demás sí.";
}

export function FormMovimiento({ movimientoId }: { movimientoId?: string }) {
  const { ligar: ligarFactura, pregunta: preguntaFactura } = useLigarFactura();
  const editando = Boolean(movimientoId);
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { empresa } = useEmpresa();

  const [cuentas, setCuentas] = useState<Cuenta[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [loadingCat, setLoadingCat] = useState(false);

  const [tipo, setTipo] = useState<TipoMovimiento>(
    (searchParams?.get("tipo") as TipoMovimiento) ?? "ingreso"
  );
  /* Gasto general de la empresa (Mike, 1-oct-2026): un egreso que no va a
   * ningún proyecto —renta, máquinas, herramienta, licencias—. Se guarda
   * con `categoria: gasto_general` y sin proyecto. `categoriaDeLaCarga`
   * recuerda lo que traía al abrir: si se le quita la marca al corregir,
   * hay que mandar la categoría vacía para borrarla, no `undefined`. */
  const [gastoGeneral, setGastoGeneral] = useState(false);
  const [categoriaDeLaCarga, setCategoriaDeLaCarga] = useState<string>("");
  const [monto, setMonto] = useState("");
  const [fecha, setFecha] = useState(aDia(new Date()));
  const [proyectoId, setProyectoId] = useState(searchParams?.get("proyecto") ?? "");
  const [cuentaId, setCuentaId] = useState("");
  /* ?contraparte= la deja puesta: «Registrar pago» desde el proveedor (21-nov-2026). */
  const [contraparteId, setContraparteId] = useState(searchParams?.get("contraparte") ?? "");
  const [productoId, setProductoId] = useState("");
  /* El anticipo por ítem (contrato 0.70.0). Mike, 6-oct-2026: «a la hora de
   * registrar un pago, se debe poder alocar cantidades a cada ítem. Puede
   * definirse por monto, por porcentaje, o distribuir entre los ítems
   * seleccionados». Es uno de los dos candados del cronograma de quell101:
   * sin anticipo, la pieza corre desde hoy. Se reparte lo que se quiera del
   * pago (no tiene que ser todo); lo que no se reparte queda al proyecto. */
  const [repartir, setRepartir] = useState(false);
  const [modoReparto, setModoReparto] = useState<"monto" | "porcentaje" | "proporcional" | "iguales">("monto");
  const [selItems, setSelItems] = useState<Set<string>>(new Set());
  const [valores, setValores] = useState<Record<string, string>>({});
  const [teniaAnticipos, setTeniaAnticipos] = useState(false);
  const [descripcion, setDescripcion] = useState("");
  const [showNota, setShowNota] = useState(false);
  /* La factura, en tres estados y no en una palomita.
   *
   * «Ya se facturó» y «falta facturar» no son lo mismo que sí y no: falta el
   * tercero, «no lleva factura», que es el préstamo del socio, la devolución
   * o el traspaso. Sin ése, o se marca una mentira o el movimiento se queda
   * para siempre en la lista de pendientes y la lista deja de leerse.
   *
   * Un cobro a cliente arranca en «falta facturar», que es lo que casi
   * siempre pasa. Un egreso arranca en «no lleva»: los que sí la llevan
   * vienen de una orden de compra, que ya trae el dato desde que se pidió. */
  const [factura, setFactura] = useState<"ya" | "falta" | "no">("falta");
  /* Los datos de la factura, cuando se escoge «Ya se facturó».
   *
   * Se capturan AQUÍ y no en otra pantalla. El texto de ayuda prometía
   * «te llevo a capturar el folio fiscal», y lo que hacía era mandar a la
   * lista de pendientes a buscar el renglón: eso no es capturar una
   * factura. Mike lo dijo con todas sus letras el 20-sep. */
  const [uuid, setUuid] = useState("");
  const [rfcFactura, setRfcFactura] = useState("");
  const [fechaFactura, setFechaFactura] = useState("");
  const [ivaFactura, setIvaFactura] = useState("");
  /* 0.112.0 · Buscar la factura entre los CFDI que ya están (Mike, 19-nov-2026:
   * «agregar la opción de buscar factura y que revise en los CFDIs si alguno
   * coincide o está cerca y los sugiera»). Si se escoge una, al guardar se
   * LIGA esa factura; no se crea otra con el mismo folio. */
  const [sugeridas, setSugeridas] = useState<FacturaSugerida[] | null>(null);
  const [buscandoFactura, setBuscandoFactura] = useState(false);
  const [errorBusqueda, setErrorBusqueda] = useState("");
  const [facturaElegida, setFacturaElegida] = useState<FacturaSugerida | null>(null);
  const [archivoFactura, setArchivoFactura] = useState<File | null>(null);
  /** Lo que ya está colgado, en modo corrección. */
  const [colgados, setColgados] = useState<ArchivoOrden[]>([]);
  const [quickCreate, setQuickCreate] = useState<QuickCreate>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  /* Modo corrección. `bloqueado` guarda el porqué cuando este movimiento no
   * se puede corregir aquí; la razón se enseña en pantalla en vez de dejar
   * un formulario que va a fallar al guardar. */
  const [cargandoMov, setCargandoMov] = useState(editando);
  const [bloqueado, setBloqueado] = useState("");
  /* El monto de un movimiento YA facturado no se toca; lo demás de ese
   * movimiento sí. Por eso se guarda el importe original: lo que se prohíbe
   * es CAMBIARLO, no corregirle la nota o el proyecto. */
  const [montoFijo, setMontoFijo] = useState(false);
  /* 0.117.0 · Con UNA factura ligada el monto sí se cambia (hasta el total de
   * la factura) y la API mueve la liga y el IVA con él (Mike, 8-dic-2026: «No
   * me deja editar este movimiento (…) deben ser $34,800 como en la
   * factura»). Con varias, o marcado a mano sin factura, sigue fijo y se dice
   * por qué. `null` mientras se leen. */
  const [ligadas, setLigadas] = useState<FacturaDeUnPago[] | null>(null);
  const [montoOriginal, setMontoOriginal] = useState("");
  /* Hay movimientos que legítimamente NO tienen contraparte: un ajuste, un
   * gasto fijo, la caseta de la carretera, algo importado de antes. El
   * formulario los daba por imposibles sin decirlo —el botón de guardar se
   * quedaba apagado y picarle no hacía nada—, y encima la única salida
   * habría sido colgarle un proveedor inventado: un pago atribuido a quien
   * nunca lo cobró, que es peor que no poder corregirlo.
   *
   * Aquí se guarda lo que traía para poder conservarlo tal cual. */
  const [contraparteOriginal, setContraparteOriginal] =
    useState<{ tipo: string; nombre: string } | null>(null);

  /* Corregir: se trae lo que hay y se prellena. Las dos cerraduras se
   * revisan aquí para poder EXPLICARLAS, y otra vez en la escritura, que es
   * donde de verdad cuentan: una pantalla vieja en un teléfono que no se ha
   * refrescado sigue mandando lo de antes. */
  useEffect(() => {
    if (!movimientoId) return;
    let vivo = true;
    (async () => {
      try {
        const m = await getMovimiento(movimientoId);
        if (!vivo) return;
        if (!m) { setBloqueado("Ese movimiento ya no existe."); return; }
        if (m.transfer_id) {
          setBloqueado(
            "Esto es una transferencia entre cuentas: son dos movimientos espejo y " +
            "corregir uno solo dejaría las dos cuentas descuadradas. Bórrala desde la " +
            "lista —se van las dos patas— y vuélvela a capturar.",
          );
          return;
        }
        // Las llaves, antes de escribir: dicen a los efectos de limpieza que
        // ese valor lo puso la carga y que no hay nada que tirar.
        tipoDeLaCarga.current = m.tipo;
        proyectoDeLaCarga.current = m.proyecto_id ?? "";

        setMontoFijo(Boolean(m.facturado));
        if (m.facturado) {
          facturasDelPago(movimientoId).then((d) => {
            if (!vivo) return;
            setLigadas(d.ligadas);
            if (d.ligadas.length === 1) setMontoFijo(false);
          }).catch(() => { /* sin la lista, el monto se queda fijo */ });
        }
        setTipo(m.tipo);
        setMonto(String(m.monto));
        setMontoOriginal(String(m.monto));
        setFecha(aDiaLocal(m.fecha));
        setCuentaId(m.cuenta_id);
        setProyectoId(m.proyecto_id ?? "");
        setContraparteId(m.contraparte_id ?? "");
        if (!m.contraparte_id) {
          setContraparteOriginal({ tipo: m.contraparte_tipo ?? "otro", nombre: m.contraparte_nombre ?? "" });
        }
        setProductoId(m.producto_id ?? "");
        setCategoriaDeLaCarga(m.categoria ?? "");
        setGastoGeneral(m.categoria === CATEGORIA_GASTO_GENERAL);
        setFactura(m.facturado ? "ya" : m.requiere_factura ? "falta" : "no");
        if (m.descripcion) { setDescripcion(m.descripcion); setShowNota(true); }
        // Lo que ya estaba repartido entre ítems, para corregirlo aquí mismo.
        anticiposDeMovimiento(movimientoId).then((lista) => {
          if (!vivo || !lista.length) return;
          setTeniaAnticipos(true); setRepartir(true); setModoReparto("monto");
          setSelItems(new Set(lista.map((a) => a.item_id)));
          setValores(Object.fromEntries(lista.map((a) => [a.item_id, String(a.monto)])));
        }).catch(() => { /* sin reparto, pero la pantalla sirve */ });
        archivosDe("movimientos", movimientoId).then((a) => { if (vivo) setColgados(a); }).catch(() => { /* sin lista, pero la pantalla sirve */ });
      } catch (e) {
        if (vivo) setBloqueado(e instanceof Error ? e.message : "No se pudo abrir el movimiento.");
      } finally {
        if (vivo) setCargandoMov(false);
      }
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movimientoId]);

  const loadCatalogos = async () => {
    setLoadingCat(true);
    try {
      const [cs, cls, pvs, prs] = await Promise.all([
        listCuentas(),
        listClientes(),
        listProveedores(),
        listProyectos(),
      ]);
      setCuentas(cs);
      setClientes(cls);
      setProveedores(pvs);
      setProyectos(prs);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error catálogo");
    } finally {
      setLoadingCat(false);
    }
  };

  /* Los catálogos son los de la empresa, que es una: se cargan en cuanto se
   * sabe de ella. Lo que la carga de un movimiento prellenó —cuenta,
   * proyecto, contraparte— no se toca aquí: no hay nada de otro lado que
   * limpiar. */
  useEffect(() => {
    if (!empresa) return;
    setQuickCreate(null);
    loadCatalogos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresa]);

  const proyectoSel = proyectos.find((p) => p.id === proyectoId);
  const itemsDelProyecto = proyectoSel?.items ?? [];
  const productoSel = itemsDelProyecto.find((pr) => pr.id === productoId);

  /* Lo que le toca a cada ítem según el modo, redondeado al centavo. Por
   * monto: lo tecleado. Por porcentaje: ese tanto del pago. Proporcional:
   * el pago repartido según el precio de cada ítem escogido. Iguales: el
   * pago entre los escogidos, en partes iguales. */
  const montoNum = parseFloat(monto) || 0;
  const asignaciones = useMemo(() => {
    if (!repartir) return [] as Array<{ item_id: string; monto: number }>;
    const escogidos = itemsDelProyecto.filter((it) => selItems.has(it.id));
    const centavos = (x: number) => Math.round(x * 100) / 100;
    if (modoReparto === "monto") return escogidos.map((it) => ({ item_id: it.id, monto: centavos(parseFloat(valores[it.id] ?? "") || 0) }));
    if (modoReparto === "porcentaje") return escogidos.map((it) => ({ item_id: it.id, monto: centavos(montoNum * (parseFloat(valores[it.id] ?? "") || 0) / 100) }));
    if (modoReparto === "iguales") return escogidos.map((it) => ({ item_id: it.id, monto: escogidos.length ? centavos(montoNum / escogidos.length) : 0 }));
    const base = escogidos.reduce((s, it) => s + (it.monto || 0), 0);
    return escogidos.map((it) => ({ item_id: it.id, monto: base ? centavos(montoNum * (it.monto || 0) / base) : 0 }));
  }, [repartir, itemsDelProyecto, selItems, modoReparto, valores, montoNum]);
  const repartido = Math.round(asignaciones.reduce((s, a) => s + a.monto, 0) * 100) / 100;
  const sobraReparto = Math.round((montoNum - repartido) * 100) / 100;
  const escoge = (id: string, si: boolean) => setSelItems((prev) => { const n = new Set(prev); if (si) n.add(id); else n.delete(id); return n; });

  const fechaFacturaTocada = useRef(false);
  const ivaTocado = useRef(false);
  useEffect(() => {
    if (!fechaFacturaTocada.current) setFechaFactura(fecha);
  }, [fecha]);

  /* El IVA se propone al 16 % desde el total, que es lo que es casi
   * siempre; si no, se corrige antes de guardar. El subtotal sale de la
   * resta, así que la factura siempre cuadra con el movimiento al centavo. */
  useEffect(() => {
    if (ivaTocado.current) return;
    const total = parseFloat(monto);
    setIvaFactura(total > 0 ? (Math.round(total * 100 * 16 / 116) / 100).toFixed(2) : "");
  }, [monto]);

  const tipoDeLaCarga = useRef<string | null>(null);
  useEffect(() => {
    if (tipoDeLaCarga.current === tipo) { tipoDeLaCarga.current = null; return; }
    tipoDeLaCarga.current = null;
    setFactura(tipo === "ingreso" ? "falta" : "no");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo]);

  // Ingreso a un proyecto de un cliente: preselecciona al cliente del proyecto
  const proyectoDeLaCarga = useRef<string | null>(null);
  useEffect(() => {
    if (proyectoDeLaCarga.current === proyectoId) { proyectoDeLaCarga.current = null; return; }
    proyectoDeLaCarga.current = null;
    setProductoId("");
    if (tipo === "ingreso" && proyectoSel?.cliente_id) setContraparteId(proyectoSel.cliente_id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proyectoId, tipo]);
  const proveedoresDelProyecto = useMemo(() => {
    if (!proyectoSel) return proveedores;
    const ids = new Set(proyectoSel.partidas.map((p) => p.proveedor_id));
    const enPartidas = proveedores.filter((p) => ids.has(p.id!));
    const otros = proveedores.filter((p) => !ids.has(p.id!));
    return [...enPartidas, ...otros];
  }, [proyectoSel, proveedores]);

  const proyectosActivos = proyectos.filter((p) => p.estado !== "cerrado");
  const contrapartes = tipo === "ingreso" ? clientes : proveedoresDelProyecto;
  const contraparteLabel = tipo === "ingreso" ? "Cliente" : "Proveedor";
  /* Se queda sin contraparte sólo si así venía Y el usuario no le puso una. */
  const sinContraparte = Boolean(contraparteOriginal) && !contraparteId;

  if (editando && (cargandoMov || bloqueado)) {
    return (
      <div className="max-w-lg">
        <Link href="/movimientos" className="text-xs text-ink-muted inline-flex items-center gap-1 mb-4 hover:text-ink-dim transition">
          <IconArrowLeft size={13} />
          Volver
        </Link>
        {cargandoMov ? (
          <p className="text-sm text-ink-muted">Cargando…</p>
        ) : (
          <div className="bg-white border border-black/5 rounded-2xl p-5">
            <p className="text-sm font-medium text-ink-dim mb-1.5">Este movimiento no se corrige desde aquí</p>
            <p className="text-xs text-ink-muted">{bloqueado}</p>
          </div>
        )}
      </div>
    );
  }

  if (!empresa) return <div className="text-sm text-ink-muted">Cargando…</div>;

  async function buscarFactura() {
    setBuscandoFactura(true); setErrorBusqueda("");
    try {
      setSugeridas(await facturasSugeridas({
        tipo, monto: parseFloat(monto) || 0, fecha,
        cliente_id: tipo === "ingreso" && contraparteId ? contraparteId : undefined,
        proyecto_id: !gastoGeneral && proyectoId ? proyectoId : undefined,
        movimiento_id: movimientoId,
      }));
    } catch (e) {
      setErrorBusqueda(e instanceof Error ? e.message : "No se pudo buscar.");
    } finally { setBuscandoFactura(false); }
  }

  function elegirFactura(f: FacturaSugerida) {
    if (facturaElegida?.id === f.id) { setFacturaElegida(null); return; }
    setFacturaElegida(f);
    setUuid(f.uuid);
    setRfcFactura((f.rfc ?? "").toUpperCase());
    fechaFacturaTocada.current = true; setFechaFactura(f.fecha.slice(0, 10));
    /* Lo que le toca de IVA a este pago si cubre lo que le falta: la
     * proporción de la factura. La API lo reparte igual al ligar. */
    const total = parseFloat(monto) || 0;
    const aplica = Math.min(total, f.restante);
    ivaTocado.current = true;
    setIvaFactura(f.total > 0 ? (Math.round(aplica * (f.iva / f.total) * 100) / 100).toFixed(2) : "0.00");
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !empresa) return;
    setError("");

    const montoNum = parseFloat(monto);
    if (!montoNum || montoNum <= 0) {
      setError("Ingresa un monto válido");
      return;
    }
    if (montoFijo && montoNum !== parseFloat(montoOriginal)) {
      setError(avisoMontoFijo(ligadas));
      return;
    }
    if (repartir && repartido > montoNum + 0.005) {
      setError(`Repartiste ${formatMonto(repartido)} entre ítems y el pago es de ${formatMonto(montoNum)}. Baja algún reparto.`);
      return;
    }
    const cuenta = cuentas.find((c) => c.id === cuentaId);
    if (!cuenta) {
      setError("Selecciona una cuenta");
      return;
    }
    const contraparteObj =
      tipo === "ingreso"
        ? clientes.find((c) => c.id === contraparteId)
        : proveedores.find((p) => p.id === contraparteId);
    if (!contraparteObj && !sinContraparte) {
      setError(
        contraparteId
          ? `Ese ${contraparteLabel.toLowerCase()} ya no está en la lista de la empresa. Escoge otro.`
          : `Selecciona un ${contraparteLabel.toLowerCase()}`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const datos: MovimientoInput = {
        tipo,
        monto: montoNum,
        fecha: delDia(fecha),
        cuenta_id: cuenta.id!,
        cuenta_nombre: cuenta.nombre,
        proyecto_id: gastoGeneral ? null : proyectoId || null,
        proyecto_nombre: gastoGeneral ? null : proyectoSel?.nombre ?? null,
        categoria: gastoGeneral
          ? CATEGORIA_GASTO_GENERAL
          : categoriaDeLaCarga === CATEGORIA_GASTO_GENERAL ? "" : undefined,
        /* Sin contraparte se conserva lo que traía, tal cual. No se le
         * inventa una para poder guardar. */
        contraparte_id: contraparteObj ? contraparteObj.id! : null,
        contraparte_tipo: contraparteObj
          ? (tipo === "ingreso" ? "cliente" : "proveedor")
          : ((contraparteOriginal?.tipo ?? "otro") as MovimientoInput["contraparte_tipo"]),
        contraparte_nombre: contraparteObj ? contraparteObj.nombre : (contraparteOriginal?.nombre ?? ""),
        producto_id: tipo === "ingreso" && productoSel ? productoSel.id : null,
        producto_nombre: tipo === "ingreso" && productoSel ? productoSel.nombre : null,
        /* SIN `|| undefined`. En el guardado, `undefined` quiere decir «no
         * toques este campo», así que vaciar la nota no la borraba: se
         * mandaba `undefined` y la API conservaba la de antes. Agregar sí
         * funcionaba; borrar no. Mike lo reportó el 21-sep. La cadena vacía
         * sí llega y `oNulo` la vuelve nula, que es borrarla. */
        descripcion: descripcion.trim(),
        /* «Ya se facturó» también espera factura: la espera es lo que hace
         * que se persiga si mañana la cancelan. Lo que la saca de la lista
         * de pendientes es `facturado`, que se marca aparte con su UUID. */
        requiere_factura: factura !== "no",
      };
      const id = movimientoId
        ? (await updateMovimiento(movimientoId, datos), movimientoId)
        : await createMovimiento(user.uid, datos);

      /* El reparto del anticipo, colgado del movimiento que se acaba de
       * guardar. Se manda entero (se reemplaza); si se quitó la marca y
       * antes había reparto, se manda vacío para quitarlo. */
      if (tipo === "ingreso" && !gastoGeneral && proyectoId && (repartir || teniaAnticipos)) {
        await ponerAnticipos(id, repartir ? asignaciones.filter((a) => a.monto > 0) : []);
      }

      /* Si dijo «ya se facturó», la factura se captura y se cuelga AQUÍ
       * mismo, del movimiento que se acaba de guardar. Nunca se crea otro
       * movimiento: una factura no es un cobro aparte.
       *
       * El total de la factura es el del movimiento, siempre. Así no puede
       * quedar una factura por una cifra y su movimiento por otra, que es
       * de donde sale el IVA que se entera. */
      if (factura === "ya" && facturaElegida && facturaElegida.uuid === uuid.trim()) {
        /* Una factura que ya está: se liga por lo que quepa y la API le
         * reparte al pago su parte del IVA. */
        await ligarFactura(facturaElegida.id, id);
      } else if (factura === "ya" && uuid.trim()) {
        const ivaNum = Number(ivaFactura) || 0;
        const c = await crearCfdi({
          uuid: uuid.trim(), tipo,
          rfc: rfcFactura.trim().toUpperCase() || null,
          subtotal: montoNum - ivaNum, iva: ivaNum, retenciones: 0,
          total: montoNum, fecha: fechaFactura || fecha,
        });
        await ligarCfdi(c.id, id);
      }

      /* El archivo se cuelga SIEMPRE que haya uno, y esto estaba adentro del
       * `if` de arriba. Mike lo reportó el 21-sep: «no se están guardando
       * los PDFs que adjunto en los detalles de los movimientos».
       *
       * Tenía razón y era peor de lo que suena: el archivo sólo subía si
       * además habías marcado «ya se facturó» Y tecleado el folio fiscal.
       * Un comprobante en PDF —una ficha de transferencia, un recibo— no
       * trae UUID, así que se perdía sin decir nada. La pantalla enseñaba su
       * vista previa, guardabas, y el archivo no llegaba a ningún lado.
       *
       * Un comprobante no depende de que haya factura: son dos cosas. */
      if (archivoFactura) await subirArchivo("movimientos", id, archivoFactura);

      /* Si se abrió desde un proyecto («Registrar cobro») o un proveedor
       * («Registrar pago»), regresa ahí. Sólo esas rutas: nunca a otra página
       * por la URL. */
      const volver = searchParams?.get("volver") ?? "";
      router.push(/^\/(proyectos|proveedores)\/[A-Za-z0-9_-]+$/.test(volver) ? volver : "/movimientos");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al crear movimiento");
    } finally {
      setSubmitting(false);
    }
  };

  const isIngreso = tipo === "ingreso";
  const accentBg = isIngreso ? "bg-mint-50" : "bg-mauve-50";
  const accentTxt = isIngreso ? "text-mint-900" : "text-mauve-900";
  const accentLabel = isIngreso ? "text-mint-label" : "text-mauve-label";
  const symbol = isIngreso ? "+" : "−";

  return (
    <div className="max-w-lg">
      <Link
        href="/movimientos"
        className="text-xs text-ink-muted inline-flex items-center gap-1 mb-4 hover:text-ink-dim transition"
      >
        <IconArrowLeft size={13} />
        Volver
      </Link>

      {preguntaFactura}
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Hero: monto + tipo */}
        <div className={`${accentBg} rounded-3xl p-6`}>
          <div className="flex items-baseline gap-2">
            <span className={`text-3xl font-medium ${accentTxt}`}>{symbol}</span>
            <span className={`text-xs font-medium ${accentLabel} mb-1`}>
              {empresa?.moneda ?? "MXN"}
            </span>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              placeholder="0"
              className={`flex-1 bg-transparent border-none text-4xl font-medium tracking-tight ${accentTxt} placeholder-current placeholder-opacity-30 focus:outline-none min-w-0`}
              autoFocus
            />
          </div>
          {montoFijo && <p className="text-[11px] text-ink-muted mt-1" data-monto-fijo>{avisoMontoFijo(ligadas)}</p>}
          {!montoFijo && ligadas?.length === 1 && (
            <p className="text-[11px] text-ink-muted mt-1" data-factura-del-pago>
              Ligado a la factura {folioDe(ligadas[0])} de {formatMonto(ligadas[0].total)}. Si cambias el monto, la liga y el IVA
              se mueven con él, hasta el total de la factura.
            </p>
          )}

          <div className="grid grid-cols-2 gap-2 mt-4">
            <button
              type="button"
              onClick={() => {
                setTipo("ingreso");
                setGastoGeneral(false);
                setContraparteId("");
                setQuickCreate(null);
              }}
              className={`px-3 py-2.5 rounded-xl border text-sm font-medium flex items-center justify-center gap-1.5 transition ${
                isIngreso
                  ? "bg-white border-mint-900 text-mint-900"
                  : "bg-transparent border-transparent text-ink-muted hover:bg-white/50"
              }`}
            >
              <IconArrowDownLeft size={14} />
              Ingreso
            </button>
            <button
              type="button"
              onClick={() => {
                setTipo("egreso");
                setContraparteId("");
                setQuickCreate(null);
              }}
              className={`px-3 py-2.5 rounded-xl border text-sm font-medium flex items-center justify-center gap-1.5 transition ${
                !isIngreso
                  ? "bg-white border-mauve-900 text-mauve-900"
                  : "bg-transparent border-transparent text-ink-muted hover:bg-white/50"
              }`}
            >
              <IconArrowUpRight size={14} />
              Egreso
            </button>
          </div>
          {!isIngreso && (
            <label htmlFor="gasto-general" className="mt-3 flex items-start gap-2 text-sm text-ink-dim cursor-pointer">
              <input
                id="gasto-general"
                type="checkbox"
                checked={gastoGeneral}
                onChange={(e) => {
                  setGastoGeneral(e.target.checked);
                  if (e.target.checked) setProyectoId("");
                }}
                className="mt-0.5"
              />
              <span>
                Gasto general de la empresa
                <span className="block text-xs text-ink-muted font-normal">
                  Renta, máquinas, herramienta, licencias: no va a ningún proyecto.
                </span>
              </span>
            </label>
          )}
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-ink-dim block mb-1.5">Fecha</label>
            <input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="w-full bg-white border border-black/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-ink/40 transition"
            />
          </div>

          {loadingCat ? (
            <p className="text-xs text-ink-muted text-center py-3">Cargando catálogo…</p>
          ) : (
            <>
              {/* Proyecto (no aplica a un gasto general) */}
              {!gastoGeneral && (
              <div data-campo="proyecto">
              <SelectConCrear
                /* Al CAPTURAR un ingreso el proyecto es obligatorio: un cobro
                 * que no se sabe de qué obra es no sirve para nada después.
                 *
                 * Al CORREGIR no se obliga. Un ingreso sin proyecto puede
                 * existir —los hay importados de antes, y los que se
                 * capturaron cuando la regla no estaba—, y obligar aquí
                 * dejaría esos movimientos sin manera de corregirse: el
                 * navegador bloquea el envío del formulario en silencio, se
                 * le pica a «Guardar cambios» y no pasa NADA. Quien viene a
                 * arreglar un cero de más acabaría inventando un proyecto
                 * para poder guardar, que es peor que el error original. */
                label={`Proyecto ${isIngreso && !editando ? "*" : "(opcional)"}`}
                required={isIngreso && !editando}
                value={proyectoId}
                onChange={setProyectoId}
                emptyLabel={isIngreso ? "— Selecciona —" : "— Sin proyecto —"}
                options={proyectosActivos.map((p) => ({
                  id: p.id!,
                  label: `${p.nombre} · ${p.cliente_nombre}`,
                }))}
                createLabel="Crear nuevo proyecto"
                onOpenCreate={() =>
                  setQuickCreate(quickCreate === "proyecto" ? null : "proyecto")
                }
                isOpenCreate={quickCreate === "proyecto"}
              />
              </div>
              )}
              {quickCreate === "proyecto" && (
                <QuickCreateProyecto
                  clientes={clientes}
                  moneda={empresa?.moneda ?? "MXN"}
                  onCancel={() => setQuickCreate(null)}
                  onCreated={async (newId) => {
                    await loadCatalogos();
                    setProyectoId(newId);
                    setQuickCreate(null);
                  }}
                  onNeedCliente={() => setQuickCreate("cliente")}
                  uid={user!.uid}
                />
              )}

              {/* Producto (ingreso a proyecto con productos) */}
              {isIngreso && itemsDelProyecto.length > 0 && (
                <div>
                  <label className="text-xs font-medium text-ink-dim block mb-1.5">
                    Producto <span className="text-ink-muted font-normal">(portal del cliente)</span>
                  </label>
                  <select
                    value={productoId}
                    onChange={(e) => setProductoId(e.target.value)}
                    className="w-full bg-white border border-black/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-ink/40 transition"
                  >
                    <option value="">— Sin asignar (solo al proyecto) —</option>
                    {itemsDelProyecto.map((pr) => (
                      <option key={pr.id} value={pr.id}>
                        {pr.nombre} · {formatMonto(pr.pagado ?? 0)} / {formatMonto(pr.monto)}
                      </option>
                    ))}
                  </select>
                  {productoSel && (
                    <p className="text-xs text-ink-muted mt-1 flex items-center gap-1">Ver {productoSel.nombre} en la obra <BotonVerItem id={productoSel.id} /></p>
                  )}
                </div>
              )}

              {/* El anticipo por ítem (contrato 0.70.0; Mike, 6-oct-2026) */}
              {isIngreso && !gastoGeneral && itemsDelProyecto.length > 0 && (
                <div className="rounded-xl border border-black/10 p-3 space-y-2" data-reparto>
                  <label className="flex items-center gap-2 text-xs font-medium text-ink-dim cursor-pointer">
                    <input type="checkbox" checked={repartir} onChange={(e) => setRepartir(e.target.checked)} />
                    Repartir este pago como anticipo entre ítems
                    <span className="text-ink-muted font-normal">(candado del cronograma en quell101)</span>
                  </label>
                  {repartir && (
                    <>
                      <div className="flex flex-wrap gap-1.5">
                        {([["monto", "Por monto"], ["porcentaje", "Por porcentaje"], ["proporcional", "Proporcional al precio"], ["iguales", "En partes iguales"]] as const).map(([k, t]) => (
                          <button key={k} type="button" onClick={() => setModoReparto(k)}
                            className={`px-2.5 py-1 rounded-lg text-xs border transition ${modoReparto === k ? "bg-ink text-white border-ink" : "bg-white border-black/10 text-ink-dim hover:border-black/30"}`}>
                            {t}
                          </button>
                        ))}
                      </div>
                      <div className="space-y-1">
                        {itemsDelProyecto.map((it) => {
                          const sel = selItems.has(it.id);
                          const a = asignaciones.find((x) => x.item_id === it.id);
                          return (
                            <div key={it.id} className={`flex items-center gap-2 text-xs rounded-lg px-2 py-1.5 ${sel ? "bg-mint-50" : "bg-white"}`} data-reparto-item={it.id}>
                              <input type="checkbox" checked={sel} onChange={(e) => escoge(it.id, e.target.checked)} />
                              <span className="flex-1 min-w-0 truncate">
                                {it.clave ? <b className="font-medium">{it.clave}</b> : null} {it.nombre}
                                <span className="text-ink-muted"> · {formatMonto(it.monto)}{it.anticipo ? ` · ya ${formatMonto(it.anticipo)}` : ""}</span>
                              </span>
                              <BotonVerItem id={it.id} />
                              {sel && (modoReparto === "monto" || modoReparto === "porcentaje") ? (
                                <span className="flex items-center gap-1">
                                  {modoReparto === "monto" ? <span className="text-ink-muted">$</span> : null}
                                  <input type="number" min="0" step={modoReparto === "monto" ? "0.01" : "0.1"} inputMode="decimal"
                                    value={valores[it.id] ?? ""} onChange={(e) => setValores({ ...valores, [it.id]: e.target.value })}
                                    className="w-24 bg-white border border-black/10 rounded-lg px-2 py-1 text-xs text-right focus:outline-none focus:border-ink/40" />
                                  {modoReparto === "porcentaje" ? <span className="text-ink-muted">%</span> : null}
                                </span>
                              ) : sel ? (
                                <span className="tabular-nums text-ink-dim">{formatMonto(a?.monto ?? 0)}</span>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                      <p className={`text-xs ${sobraReparto < 0 ? "text-mauve-900" : "text-ink-muted"}`} data-reparto-total>
                        Repartido {formatMonto(repartido)} de {formatMonto(montoNum)}
                        {sobraReparto > 0 ? ` · ${formatMonto(sobraReparto)} quedan al proyecto sin ítem` : sobraReparto < 0 ? ` · te pasas por ${formatMonto(-sobraReparto)}` : ""}
                      </p>
                    </>
                  )}
                </div>
              )}

              {/* Cuenta */}
              <div>
                <label className="text-xs font-medium text-ink-dim block mb-1.5">
                  Cuenta <span className="text-mauve-900">*</span>
                </label>
                <select
                  required
                  value={cuentaId}
                  onChange={(e) => setCuentaId(e.target.value)}
                  className="w-full bg-white border border-black/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-ink/40 transition"
                >
                  <option value="">— Selecciona —</option>
                  {cuentas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} · {formatMonto(c.saldo_actual, c.moneda)}
                    </option>
                  ))}
                </select>
                {cuentas.length === 0 && (
                  <p className="text-xs text-ink-muted mt-1">
                    Sin cuentas.{" "}
                    <Link href="/cuentas/nueva" className="underline">
                      Crear cuenta
                    </Link>
                  </p>
                )}
              </div>

              {/* Contraparte */}
              <SelectConCrear
                label={sinContraparte ? contraparteLabel : `${contraparteLabel} *`}
                required={!sinContraparte}
                value={contraparteId}
                onChange={setContraparteId}
                emptyLabel={
                  contraparteOriginal
                    ? `Sin ${contraparteLabel.toLowerCase()}${contraparteOriginal.nombre ? ` · ${contraparteOriginal.nombre}` : ""}`
                    : "— Selecciona —"
                }
                hint={
                  sinContraparte
                    ? `Este movimiento se capturó sin ${contraparteLabel.toLowerCase()} y así se queda. Si le pones uno, se guarda con ése.`
                    : undefined
                }
                options={contrapartes.map((c) => ({ id: c.id!, label: c.nombre }))}
                createLabel={`Crear nuevo ${contraparteLabel.toLowerCase()}`}
                onOpenCreate={() =>
                  setQuickCreate(
                    quickCreate === (isIngreso ? "cliente" : "proveedor")
                      ? null
                      : isIngreso
                      ? "cliente"
                      : "proveedor"
                  )
                }
                isOpenCreate={
                  quickCreate === (isIngreso ? "cliente" : "proveedor")
                }
              />
              {quickCreate === "cliente" && (
                <QuickCreateCliente
                  onCancel={() => setQuickCreate(null)}
                  onCreated={async (newId) => {
                    await loadCatalogos();
                    if (tipo === "ingreso") setContraparteId(newId);
                    setQuickCreate(null);
                  }}
                  uid={user!.uid}
                />
              )}
              {quickCreate === "proveedor" && (
                <QuickCreateProveedor
                  onCancel={() => setQuickCreate(null)}
                  onCreated={async (newId) => {
                    await loadCatalogos();
                    if (tipo === "egreso") setContraparteId(newId);
                    setQuickCreate(null);
                  }}
                  uid={user!.uid}
                />
              )}

              {/* Nota */}
              {!showNota ? (
                <button
                  type="button"
                  onClick={() => setShowNota(true)}
                  className="text-xs text-ink-muted hover:text-ink-dim transition flex items-center gap-1"
                >
                  <IconChevronDown size={12} />
                  Agregar nota
                </button>
              ) : (
                <div>
                  <label className="text-xs font-medium text-ink-dim block mb-1.5">Nota</label>
                  <input
                    type="text"
                    maxLength={200}
                    value={descripcion}
                    onChange={(e) => setDescripcion(e.target.value)}
                    placeholder="Ej: Factura 456, anticipo 2a parcialidad…"
                    className="w-full bg-white border border-black/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-ink/40 transition"
                    autoFocus
                  />
                </div>
              )}

              {/* LO FISCAL, EN DOS PASOS. Mike, 21-sep: «ese marcador de
                  facturado son 2 pasos: uno que indica si ese monto es
                  facturado —o sea que se desglosa el IVA—, y eso activa otro
                  marcador que dice si ya se facturó o no. Si un movimiento
                  no va fiscalizado, no tiene caso el marcador de si ya se
                  hizo la factura».

                  Tenía razón y los DATOS ya estaban así: `requiere_factura`
                  dice si lleva, `facturado` dice si ya se expidió. Era la
                  pantalla la que los había aplastado en un solo control de
                  tres botones, donde «no lleva» y «falta» parecían del mismo
                  tipo de decisión y no lo son: la primera es qué ES el
                  movimiento, la segunda es en qué VA. */}
              <div>
                <label className="text-xs font-medium text-ink-dim block mb-1.5">¿Este monto se factura?</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    [true, "Sí, lleva factura"],
                    [false, "No lleva"],
                  ] as const).map(([lleva, texto]) => (
                    <button
                      key={String(lleva)}
                      type="button"
                      /* Al prender, arranca en «todavía no»: decir que lleva
                         factura no es decir que ya se hizo. Al apagar, se
                         va a «no lleva» y el segundo paso desaparece con
                         todo y sus datos. */
                      onClick={() => setFactura(lleva ? (factura === "no" ? "falta" : factura) : "no")}
                      aria-pressed={lleva === (factura !== "no")}
                      className={`rounded-xl px-2 py-2 text-xs border transition ${
                        lleva === (factura !== "no")
                          ? "bg-ink text-white border-ink"
                          : "bg-white text-ink-dim border-black/10 hover:border-ink/30"
                      }`}
                    >
                      {texto}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-ink-muted mt-1.5">
                  {factura === "no"
                    ? "No se le desglosa IVA y no aparece en pendientes. Para un préstamo, un traspaso o una devolución."
                    : "Se le desglosa el IVA y cuenta para lo fiscal."}
                </p>

                {/* El segundo paso sólo existe si el primero dijo que sí. */}
                {factura !== "no" && (
                  <div className="mt-3">
                    <label className="text-xs font-medium text-ink-dim block mb-1.5">¿Ya se expidió la factura?</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([
                        ["ya", "Ya se expidió"],
                        ["falta", "Todavía no"],
                      ] as const).map(([v, texto]) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setFactura(v)}
                          aria-pressed={factura === v}
                          className={`rounded-xl px-2 py-2 text-xs border transition ${
                            factura === v
                              ? "bg-ink text-white border-ink"
                              : "bg-white text-ink-dim border-black/10 hover:border-ink/30"
                          }`}
                        >
                          {texto}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-ink-muted mt-1.5">
                      {factura === "ya"
                        ? "Captura aquí el folio fiscal y, si quieres, cuelga el archivo."
                        : "Se queda en «pendientes de facturar» hasta que la captures."}
                    </p>
                  </div>
                )}

                {factura === "ya" && (
                  <div className="mt-3 bg-cream rounded-xl p-3 space-y-3">
                    <div>
                      <label htmlFor="uuid-factura" className="text-xs font-medium text-ink-dim block mb-1.5">
                        Folio fiscal (UUID)
                      </label>
                      <input
                        id="uuid-factura"
                        type="text"
                        value={uuid}
                        onChange={(e) => { setUuid(e.target.value); if (facturaElegida && e.target.value.trim() !== facturaElegida.uuid) setFacturaElegida(null); }}
                        placeholder="A1B2C3D4-…"
                        className="w-full bg-white border border-black/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-ink/40 transition"
                      />
                    </div>

                    <div data-buscar-factura>
                      <button
                        type="button"
                        onClick={buscarFactura}
                        disabled={buscandoFactura || !(parseFloat(monto) > 0)}
                        className="w-full rounded-xl border border-ink/20 bg-white px-3 py-2 text-xs font-medium text-ink hover:border-ink/40 disabled:opacity-50 transition"
                      >
                        {buscandoFactura ? "Buscando en las facturas…" : "Buscar factura"}
                      </button>
                      {!(parseFloat(monto) > 0) && <p className="text-[11px] text-ink-muted mt-1">Pon el monto para buscar.</p>}
                      {errorBusqueda && <p className="text-[11px] text-red-700 mt-1">{errorBusqueda}</p>}
                      {sugeridas && (
                        sugeridas.length === 0 ? (
                          <p className="text-[11px] text-ink-muted mt-1.5" data-sin-sugeridas>
                            Ninguna factura coincide ni se acerca a {formatMonto(parseFloat(monto) || 0, empresa?.moneda ?? "MXN")}. Captura el folio a mano o deja «Todavía no».
                          </p>
                        ) : (
                          <ul className="mt-2 space-y-1.5" data-sugeridas>
                            {sugeridas.map((f) => {
                              const elegida = facturaElegida?.id === f.id;
                              const nombre = [f.serie, f.folio].filter(Boolean).join("-") || `${f.uuid.slice(0, 8)}…`;
                              const marca = f.coincide === "exacto" ? "Coincide" : f.coincide === "sin_iva" ? "Coincide sin IVA" : f.coincide === "cerca" ? "Cerca" : "Del cliente";
                              return (
                                <li key={f.id}>
                                  <button
                                    type="button"
                                    onClick={() => elegirFactura(f)}
                                    aria-pressed={elegida}
                                    data-sugerida={nombre}
                                    className={`w-full text-left rounded-xl border px-3 py-2 text-xs transition ${elegida ? "border-ink bg-ink text-white" : "border-black/10 bg-white hover:border-ink/30"}`}
                                  >
                                    <div className="flex items-baseline justify-between gap-2">
                                      <strong>Factura {nombre}</strong>
                                      <span className={`rounded-full px-2 py-0.5 text-[10px] ${elegida ? "bg-white/20" : f.coincide === "exacto" || f.coincide === "sin_iva" ? "bg-emerald-100 text-emerald-800" : "bg-black/5 text-ink-dim"}`}>{marca}</span>
                                    </div>
                                    <div className={`mt-0.5 ${elegida ? "text-white/80" : "text-ink-muted"}`}>
                                      {f.razon_social ?? f.rfc ?? "—"} · {f.fecha.slice(0, 10)}{f.dias ? ` (${f.dias} d)` : ""}
                                    </div>
                                    <div className="mt-0.5 tabular-nums">
                                      Total {formatMonto(f.total, "MXN")} · sin IVA {formatMonto(f.subtotal, "MXN")}
                                      {f.restante < f.total - 0.5 ? ` · le faltan ${formatMonto(f.restante, "MXN")}` : ""}
                                      {f.coincide !== "exacto" && f.coincide !== "sin_iva" && f.diferencia ? ` · diferencia ${formatMonto(f.diferencia, "MXN")}` : ""}
                                    </div>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )
                      )}
                      {facturaElegida && (
                        <p className="text-[11px] text-ink-muted mt-1.5" data-factura-elegida>
                          Al guardar se liga la factura que ya está; no se crea otra. El pago toma su parte del IVA de la factura.
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label htmlFor="rfc-factura" className="text-xs font-medium text-ink-dim block mb-1.5">
                          RFC
                        </label>
                        <input
                          id="rfc-factura"
                          type="text"
                          value={rfcFactura}
                          onChange={(e) => setRfcFactura(e.target.value.toUpperCase())}
                          className="w-full bg-white border border-black/10 rounded-xl px-2 py-2 text-sm focus:outline-none focus:border-ink/40 transition"
                        />
                      </div>
                      <div>
                        <label htmlFor="fecha-factura" className="text-xs font-medium text-ink-dim block mb-1.5">
                          Fecha
                        </label>
                        <input
                          id="fecha-factura"
                          type="date"
                          value={fechaFactura}
                          onChange={(e) => { fechaFacturaTocada.current = true; setFechaFactura(e.target.value); }}
                          className="w-full bg-white border border-black/10 rounded-xl px-2 py-2 text-sm focus:outline-none focus:border-ink/40 transition"
                        />
                      </div>
                      <div>
                        <label htmlFor="iva-factura" className="text-xs font-medium text-ink-dim block mb-1.5">
                          IVA
                        </label>
                        <input
                          id="iva-factura"
                          type="number"
                          step="0.01"
                          value={ivaFactura}
                          onChange={(e) => { ivaTocado.current = true; setIvaFactura(e.target.value); }}
                          className="w-full bg-white border border-black/10 rounded-xl px-2 py-2 text-sm tabular-nums focus:outline-none focus:border-ink/40 transition"
                        />
                      </div>
                    </div>

                    <p className="text-[11px] text-ink-muted">
                      El total de la factura es el del movimiento: {formatMonto(parseFloat(monto) || 0, empresa?.moneda ?? "MXN")}.
                      El subtotal sale de restarle el IVA, así que siempre cuadran al centavo.
                      {!uuid.trim() && " Sin folio fiscal se guarda como «falta facturar»."}
                    </p>
                  </div>
                )}

                {/* EL COMPROBANTE, colgado del movimiento y no de la
                    factura. Estaba adentro del bloque de «ya se facturó»,
                    así que para colgar una ficha de transferencia había que
                    decir que ya se había facturado, que es mentira. Son dos
                    cosas: la factura es del SAT, el comprobante es del
                    movimiento.

                    Arrastrar, pegar o escoger, y ver lo que se va a colgar
                    antes de guardar. Mike, 20-sep: «quiero poder arrastrar
                    los archivos para subirlos. Y que me muestre un preview
                    del archivo abajo».

                    Desde el 1-oct-2026 también una FOTO (Mike: «el
                    comprobante también pueda ser una imagen»): la ficha que
                    manda el banco por WhatsApp, la foto del recibo. En el
                    teléfono, `image/*` en el campo abre la cámara. */}
                <div className="mt-3">
                  <SoltarArchivo
                    id="archivo-factura"
                    etiqueta="El comprobante (foto, PDF o XML) — opcional"
                    acepta={ACEPTA_COMPROBANTE}
                    archivo={archivoFactura}
                    alEscoger={setArchivoFactura}
                    ayuda="Se cuelga del movimiento, haya factura o no. En el teléfono puedes tomarle foto."
                  />
                  {colgados.length > 0 && (
                    <div className="mt-2" data-colgados={colgados.length}>
                      <p className="text-[11px] text-ink-muted mb-1">Ya colgado{colgados.length === 1 ? "" : "s"}:</p>
                      <div className="flex flex-wrap gap-2">
                        {colgados.map((a) => (
                          <a
                            key={a.id} href={urlArchivo(a.id)} target="_blank" rel="noreferrer"
                            className="border border-black/10 rounded-xl overflow-hidden bg-white hover:border-black/30 transition text-[11px] text-ink-dim"
                            title={a.nombre}
                          >
                            {/^image\//.test(a.mime ?? "") ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={urlArchivo(a.id)} alt={a.nombre} loading="lazy" className="h-20 w-28 object-cover" />
                            ) : (
                              <span className="block px-2.5 py-2 max-w-[11rem] truncate">{a.nombre}</span>
                            )}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {error && (
          <p className="text-xs text-mauve-900 bg-mauve-50 px-3 py-2 rounded-xl">{error}</p>
        )}

        <div className="flex gap-2 pt-2">
          <Link
            href="/movimientos"
            className="bg-transparent border border-black/15 rounded-xl px-4 py-2 text-sm text-ink-dim hover:bg-white transition"
          >
            Cancelar
          </Link>
          <button
            type="submit"
            /* Apagado SÓLO mientras trabaja o mientras carga los catálogos.
             * Antes se apagaba también cuando faltaba un dato, y ésa era la
             * mitad callada del defecto: picarle no hacía nada y no había
             * un solo mensaje que dijera qué faltaba. Lo que falta lo dice
             * ahora el navegador (los campos obligatorios) o `handleSubmit`
             * con su frase. Un botón apagado sin explicación se ve igual
             * que uno descompuesto. */
            disabled={submitting || loadingCat}
            className="flex-1 bg-ink text-cream rounded-xl px-5 py-2 text-sm font-medium hover:bg-ink/90 disabled:opacity-50 transition"
          >
            {submitting ? (editando ? "Guardando…" : "Registrando…") : editando ? "Guardar cambios" : `Registrar ${isIngreso ? "ingreso" : "egreso"}`}
          </button>
        </div>
      </form>
    </div>
  );
}

// ─── Componentes helper ───

function SelectConCrear({
  label,
  required,
  value,
  onChange,
  options,
  emptyLabel,
  hint,
  createLabel,
  onOpenCreate,
  isOpenCreate,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  options: { id: string; label: string }[];
  emptyLabel: string;
  createLabel: string;
  onOpenCreate: () => void;
  isOpenCreate: boolean;
}) {
  return (
    <div>
      <label className="text-xs font-medium text-ink-dim block mb-1.5">{label}</label>
      <div className="flex gap-2">
        <select
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="flex-1 bg-white border border-black/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-ink/40 transition min-w-0"
        >
          <option value="">{emptyLabel}</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onOpenCreate}
          title={createLabel}
          className={`flex-shrink-0 rounded-xl px-3 py-2 text-sm border transition flex items-center gap-1 ${
            isOpenCreate
              ? "bg-ink text-cream border-ink"
              : "bg-white text-ink-dim border-black/10 hover:border-black/20"
          }`}
        >
          {isOpenCreate ? <IconX size={14} /> : <IconPlus size={14} />}
        </button>
      </div>
      {hint && <p className="text-xs text-ink-muted mt-1">{hint}</p>}
    </div>
  );
}

function QuickCreateProyecto({
  clientes,
  moneda,
  onCancel,
  onCreated,
  onNeedCliente,
  uid,
}: {
  clientes: Cliente[];
  moneda: string;
  onCancel: () => void;
  onCreated: (id: string) => void | Promise<void>;
  onNeedCliente: () => void;
  uid: string;
}) {
  const [nombre, setNombre] = useState("");
  const [clienteId, setClienteId] = useState("");
  const [precio, setPrecio] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const handleSave = async () => {
    setErr("");
    if (!nombre.trim()) return setErr("Nombre requerido");
    const cliente = clientes.find((c) => c.id === clienteId);
    if (!cliente) return setErr("Selecciona un cliente");
    setSaving(true);
    try {
      const id = await createProyecto(uid, {
        nombre: nombre.trim(),
        cliente_id: cliente.id!,
        cliente_nombre: cliente.nombre,
        precio_venta: parseFloat(precio) || 0,
        partidas: [],
        estado: "activo",
        fecha_inicio: new Date(),
      });
      await onCreated(id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Error");
      setSaving(false);
    }
  };

  return (
    <div className="bg-cream/60 rounded-xl p-3 space-y-2 border border-black/5">
      <p className="text-xs font-medium text-ink-dim">Crear proyecto rápido</p>
      <input
        type="text"
        placeholder="Nombre del proyecto"
        value={nombre}
        onChange={(e) => setNombre(e.target.value)}
        className="w-full bg-white border border-black/10 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none"
        autoFocus
      />
      {clientes.length === 0 ? (
        <div className="bg-sky-50 text-sky-900 text-xs px-2.5 py-2 rounded-lg">
          Necesitas crear un cliente primero.{" "}
          <button
            type="button"
            onClick={onNeedCliente}
            className="underline font-medium"
          >
            Crear cliente
          </button>
        </div>
      ) : (
        <select
          value={clienteId}
          onChange={(e) => setClienteId(e.target.value)}
          className="w-full bg-white border border-black/10 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none"
        >
          <option value="">— Cliente —</option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      )}
      <input
        type="number"
        step="0.01"
        min="0"
        placeholder={`Precio de venta (${moneda}) — opcional`}
        value={precio}
        onChange={(e) => setPrecio(e.target.value)}
        className="w-full bg-white border border-black/10 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none"
      />
      {err && <p className="text-xs text-mauve-900">{err}</p>}
      <div className="flex gap-2 justify-end pt-1">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="text-xs text-ink-muted px-2 py-1 hover:underline"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !nombre.trim() || clientes.length === 0}
          className="bg-ink text-cream rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-ink/90 disabled:opacity-50 transition"
        >
          {saving ? "Creando…" : "Crear proyecto"}
        </button>
      </div>
    </div>
  );
}

function QuickCreateCliente({
  onCancel,
  onCreated,
  uid,
}: {
  onCancel: () => void;
  onCreated: (id: string) => void | Promise<void>;
  uid: string;
}) {
  const [nombre, setNombre] = useState("");
  const [rfc, setRfc] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const handleSave = async () => {
    setErr("");
    if (!nombre.trim()) return setErr("Nombre requerido");
    setSaving(true);
    try {
      const id = await createCliente(uid, {
        nombre: nombre.trim(),
        rfc: rfc.trim() || undefined,
      });
      await onCreated(id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Error");
      setSaving(false);
    }
  };

  return (
    <div className="bg-cream/60 rounded-xl p-3 space-y-2 border border-black/5">
      <p className="text-xs font-medium text-ink-dim">Crear cliente rápido</p>
      <input
        type="text"
        placeholder="Nombre o razón social"
        value={nombre}
        onChange={(e) => setNombre(e.target.value)}
        className="w-full bg-white border border-black/10 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none"
        autoFocus
      />
      <input
        type="text"
        placeholder="RFC (opcional)"
        value={rfc}
        onChange={(e) => setRfc(e.target.value.toUpperCase())}
        maxLength={13}
        className="w-full bg-white border border-black/10 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none uppercase"
      />
      {err && <p className="text-xs text-mauve-900">{err}</p>}
      <div className="flex gap-2 justify-end pt-1">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="text-xs text-ink-muted px-2 py-1 hover:underline"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !nombre.trim()}
          className="bg-ink text-cream rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-ink/90 disabled:opacity-50 transition"
        >
          {saving ? "Creando…" : "Crear cliente"}
        </button>
      </div>
    </div>
  );
}

function QuickCreateProveedor({
  onCancel,
  onCreated,
  uid,
}: {
  onCancel: () => void;
  onCreated: (id: string) => void | Promise<void>;
  uid: string;
}) {
  const [nombre, setNombre] = useState("");
  const [categoria, setCategoria] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const handleSave = async () => {
    setErr("");
    if (!nombre.trim()) return setErr("Nombre requerido");
    setSaving(true);
    try {
      const id = await createProveedor(uid, {
        nombre: nombre.trim(),
        categoria: categoria.trim() || undefined,
      });
      await onCreated(id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Error");
      setSaving(false);
    }
  };

  return (
    <div className="bg-cream/60 rounded-xl p-3 space-y-2 border border-black/5">
      <p className="text-xs font-medium text-ink-dim">Crear proveedor rápido</p>
      <input
        type="text"
        placeholder="Nombre del proveedor"
        value={nombre}
        onChange={(e) => setNombre(e.target.value)}
        className="w-full bg-white border border-black/10 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none"
        autoFocus
      />
      <input
        type="text"
        placeholder="Categoría (opcional)"
        value={categoria}
        onChange={(e) => setCategoria(e.target.value)}
        className="w-full bg-white border border-black/10 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none"
      />
      {err && <p className="text-xs text-mauve-900">{err}</p>}
      <div className="flex gap-2 justify-end pt-1">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="text-xs text-ink-muted px-2 py-1 hover:underline"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !nombre.trim()}
          className="bg-ink text-cream rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-ink/90 disabled:opacity-50 transition"
        >
          {saving ? "Creando…" : "Crear proveedor"}
        </button>
      </div>
    </div>
  );
}
