"use client";

/* La liga del estado de cuenta (API 0.118.0). Mike, 11-dic-2026: «se genera
 * un link del PDF del estado de cuenta de ese momento en esa fecha. Y que ese
 * link tenga todos los rastreos posibles».
 *
 * Es el mismo papel que /imprimir/proyecto y /imprimir/cliente, pintado con los
 * números CONGELADOS que guardó la API al crear la liga (no se vuelven a pedir).
 * No pide sesión: quien la abre no tiene cuenta. Lo que se anota:
 *   · la API anota la petición al pedir los datos;
 *   · `vista` cuando la página lleva 2 s a la vista (un antivirus que abre la
 *     liga no llega aquí);
 *   · `imprimio` al imprimir o guardar como PDF;
 *   · `tiempo` al irse, con los segundos que la tuvo a la vista.
 * Al pie del PDF va la liga con `?d=pdf`: si quien guardó el PDF le pica, se
 * sabe que llegó desde el papel. Lo que pase con el PDF guardado fuera de eso,
 * ningún visor lo avisa. */

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { estadoDesdeApi, type EstadoDelProyecto } from "@/lib/estado-proyecto";
import { cuentaDesdeApi, porCobrar } from "@/lib/estado-cuenta";
import { HojaDeProyecto, Portada, ResumenContinuacion, renglonDe } from "@/components/documento/estado-editorial";
import { PORTAL_URL } from "@/lib/portal";

type Abierta = { tipo: "proyecto" | "cliente"; creado_en: string; snapshot: Record<string, any>; pedir_identidad: boolean };
type Papel = { portada: Parameters<typeof Portada>[0]["d"]; hojas: EstadoDelProyecto[]; varias: boolean };

const fechaLarga = (iso: string) =>
  new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Mexico_City" });

function papelDe(a: Abierta): Papel {
  if (a.tipo === "proyecto") {
    const e = estadoDesdeApi(a.snapshot.estado);
    return {
      varias: false, hojas: [e],
      portada: {
        titulo: e.proyecto.nombre,
        subtitulo: [e.cliente?.nombre, e.cliente?.rfc && `RFC ${e.cliente.rfc}`].filter(Boolean).join(" · "),
        generado_at: e.generado_at, empresa: e.empresa, renglones: [renglonDe(e)],
      },
    };
  }
  // El del cliente: las obras que tenían saldo por cobrar, igual que /imprimir/cliente.
  const c = cuentaDesdeApi(a.snapshot.cliente);
  const abiertas = new Set(c.proyectos.filter(porCobrar).map((p) => p.id));
  const hojas = (a.snapshot.proyectos as Array<Record<string, any>>).map(estadoDesdeApi).filter((e) => abiertas.has(e.proyecto.id));
  return {
    varias: true, hojas,
    portada: {
      titulo: c.cliente.nombre,
      subtitulo: [c.cliente.rfc && `RFC ${c.cliente.rfc}`, "Estado de cuenta por proyecto"].filter(Boolean).join(" · "),
      generado_at: hojas[0]?.generado_at ?? a.creado_en,
      empresa: hojas.find((h) => h.empresa)?.empresa ?? null,
      renglones: hojas.map(renglonDe),
    },
  };
}

export default function LigaDelEstadoDeCuenta() {
  const { token } = useParams<{ token: string }>();
  const [abierta, setAbierta] = useState<Abierta | null>(null);
  const [error, setError] = useState("");
  const [identidad, setIdentidad] = useState({ nombre: "", correo: "", lista: false });
  const desdePdf = useRef(false);

  const evento = (tipo: "vista" | "imprimio" | "tiempo", extra: Record<string, unknown> = {}, alSalir = false) => {
    const cuerpo = JSON.stringify({ tipo, origen: desdePdf.current ? "pdf" : "liga", ...extra });
    const url = `/s101/publico/envios/${encodeURIComponent(token)}/evento`;
    if (alSalir && navigator.sendBeacon) navigator.sendBeacon(url, new Blob([cuerpo], { type: "application/json" }));
    else void fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: cuerpo, keepalive: true }).catch(() => {});
  };

  useEffect(() => {
    desdePdf.current = new URLSearchParams(window.location.search).get("d") === "pdf";
    fetch(`/s101/publico/envios/${encodeURIComponent(token)}${desdePdf.current ? "?d=pdf" : ""}`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (r.ok && j.ok) { setAbierta(j.data); return; }
        setError(r.status === 410
          ? "Esta liga ya no está disponible. Pídele una nueva a quien te la mandó."
          : r.status === 429 ? "Demasiadas aperturas seguidas. Vuelve a intentar en un minuto."
            : "Esta liga no existe o ya no está disponible.");
      })
      .catch(() => setError("No se pudo abrir el estado de cuenta. Revisa tu conexión y vuelve a intentar."));
  }, [token]);

  const papel = useMemo(() => (abierta ? papelDe(abierta) : null), [abierta]);
  const listo = !!papel && (!abierta?.pedir_identidad || identidad.lista);

  /* Vista: 2 s a la vista. Tiempo: lo que estuvo a la vista, al irse. */
  useEffect(() => {
    if (!listo) return;
    let visible = 0, desde = document.visibilityState === "visible" ? Date.now() : 0, vista = false;
    const suma = () => { if (desde) { visible += Date.now() - desde; desde = 0; } };
    const reloj = window.setInterval(() => {
      const total = visible + (desde ? Date.now() - desde : 0);
      if (!vista && total >= 2000) {
        vista = true;
        evento("vista", { segundos: Math.round(total / 1000), ...(identidad.lista ? { nombre: identidad.nombre, correo: identidad.correo } : {}) });
      }
    }, 500);
    const alCambiar = () => {
      if (document.visibilityState === "visible") { desde = Date.now(); return; }
      suma();
      if (vista) evento("tiempo", { segundos: Math.round(visible / 1000) }, true);
      visible = 0;
    };
    const alImprimir = () => evento("imprimio");
    document.addEventListener("visibilitychange", alCambiar);
    window.addEventListener("pagehide", alCambiar);
    window.addEventListener("beforeprint", alImprimir);
    return () => {
      window.clearInterval(reloj);
      document.removeEventListener("visibilitychange", alCambiar);
      window.removeEventListener("pagehide", alCambiar);
      window.removeEventListener("beforeprint", alImprimir);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo]);

  useEffect(() => { if (papel) document.title = `Estado de cuenta · ${papel.portada.titulo}`; }, [papel]);

  if (error) return <div className="doc doc-mesa"><p style={{ textAlign: "center", color: "#a0472c", marginTop: 80 }} data-liga-error>{error}</p></div>;
  if (!abierta || !papel) return <div className="doc doc-mesa"><p style={{ textAlign: "center", color: "#5b6b76" }}>Abriendo el estado de cuenta…</p></div>;

  /* `pide_identidad` (apagado; Mike, 11-dic: «no pedir nada»): si un día se
   * prende, el dispositivo nuevo de una liga que ya vio otro dice quién es. */
  if (abierta.pedir_identidad && !identidad.lista) {
    return (
      <div className="doc doc-mesa">
        <form className="doc-mandos" style={{ flexDirection: "column", alignItems: "stretch" }}
          onSubmit={(e) => { e.preventDefault(); if (identidad.nombre.trim()) setIdentidad({ ...identidad, lista: true }); }}>
          <p>Antes de ver el estado de cuenta, dinos quién eres.</p>
          <input placeholder="Tu nombre" value={identidad.nombre} onChange={(e) => setIdentidad({ ...identidad, nombre: e.target.value })} required />
          <input placeholder="Tu correo" type="email" value={identidad.correo} onChange={(e) => setIdentidad({ ...identidad, correo: e.target.value })} />
          <button type="submit" className="doc-boton">Ver el estado de cuenta</button>
        </form>
      </div>
    );
  }

  const ligaEnLinea = `${window.location.origin}/v/${token}?d=pdf`;
  return (
    <div className="doc doc-mesa" data-liga={token}>
      <div className="doc-mandos">
        <span data-liga-fecha>Estado de cuenta al <b>{fechaLarga(abierta.creado_en)}</b></span>
        <button type="button" className="doc-boton" onClick={() => window.print()}>Imprimir / Guardar PDF</button>
      </div>
      <p className="doc-aviso">
        Documento con seguimiento: se registra cuándo se abre. Los números son los de esa fecha.{" "}
        <a href={PORTAL_URL} target="_blank" rel="noreferrer">Ver el estado al día</a>
      </p>
      <Portada d={papel.portada} />
      {papel.varias && <ResumenContinuacion d={papel.portada} />}
      {papel.hojas.map((e, i) => <HojaDeProyecto key={e.proyecto.id} e={e} numero={i} />)}
      <p className="doc-solo-papel">Versión en línea de este estado de cuenta: {ligaEnLinea}</p>
    </div>
  );
}
