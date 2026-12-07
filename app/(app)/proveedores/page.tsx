"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { listProveedores } from "@/lib/proveedores";
import { saldosProveedores, type SaldoProveedor } from "@/lib/proveedor-cuenta";
import { formatMonto } from "@/lib/format";
import type { Proveedor } from "@/types/schema";
import { IconTruck, IconPlus } from "@tabler/icons-react";

export default function ProveedoresPage() {
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  /* Lo que se le debe a cada uno (Mike, 21-nov-2026: «similar a la de
   * proyectos»). Si quien entra no ve costos, la API dice que no y la lista
   * se enseña sin saldos. */
  const [saldos, setSaldos] = useState<Map<string, SaldoProveedor> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    saldosProveedores().then(setSaldos).catch(() => setSaldos(null));
    listProveedores()
      .then(setProveedores)
      .catch((e) => setError(e instanceof Error ? e.message : "Error al cargar"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="text-sm text-ink-muted">Cargando…</div>;

  return (
    <div>
      <div className="flex justify-between items-baseline mb-5">
        <div>
          <h2 className="text-lg font-medium text-ink-dim">Proveedores</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Catálogo de la empresa ·{" "}
            {proveedores.length === 0
              ? "vacío"
              : `${proveedores.length} ${proveedores.length === 1 ? "proveedor" : "proveedores"}`}
            {saldos && ` · Por pagar ${formatMonto([...saldos.values()].reduce((t, x) => t + Math.max(0, x.saldo), 0), "MXN")}`}
          </p>
        </div>
        <Link
          href="/proveedores/nuevo"
          className="flex items-center gap-1.5 bg-ink hover:bg-ink/90 text-cream rounded-xl px-3.5 py-2 text-sm font-medium transition"
        >
          <IconPlus size={14} />
          Crear proveedor
        </Link>
      </div>

      {error && (
        <div className="bg-mauve-50 text-mauve-900 text-xs px-3 py-2 rounded-xl mb-4">{error}</div>
      )}

      {proveedores.length === 0 ? (
        <div className="bg-white border border-black/5 rounded-2xl p-10 text-center">
          <div className="w-14 h-14 mx-auto rounded-full bg-cream flex items-center justify-center mb-3">
            <IconTruck size={22} className="text-ink-muted" />
          </div>
          <p className="text-sm font-medium text-ink-dim mb-1">Sin proveedores</p>
          <p className="text-xs text-ink-muted mb-5 max-w-xs mx-auto">
            Un proveedor se registra una vez y sirve para todos los proyectos.
          </p>
          <Link
            href="/proveedores/nuevo"
            className="inline-flex items-center gap-1.5 bg-ink text-cream rounded-xl px-4 py-2 text-sm font-medium hover:bg-ink/90 transition"
          >
            <IconPlus size={14} />
            Crear primer proveedor
          </Link>
        </div>
      ) : (
        /* Lista, no recuadros (Mike, 7-dic-2026: «Aquí necesito que sea una
           vista de lista, no por bloques»). El que más se le debe, arriba. */
        <div className="bg-white border border-black/5 rounded-2xl overflow-hidden" data-lista-proveedores>
          <div className="hidden sm:grid grid-cols-[1fr_7rem_8rem_8rem_9rem] gap-3 px-4 py-2 text-[10px] uppercase tracking-wide text-ink-muted border-b border-black/5">
            <span>Proveedor</span><span className="text-right">Proyectos</span><span className="text-right">Acordado</span><span className="text-right">Pagado</span><span className="text-right">Saldo por pagar</span>
          </div>
          {[...proveedores]
            .sort((a, b) => (saldos?.get(b.id!)?.saldo ?? 0) - (saldos?.get(a.id!)?.saldo ?? 0) || a.nombre.localeCompare(b.nombre))
            .map((p) => {
              const s = saldos?.get(p.id!);
              return (
                <Link
                  key={p.id}
                  href={`/proveedores/${p.id}`}
                  data-proveedor={p.id}
                  className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_7rem_8rem_8rem_9rem] gap-3 items-center px-4 py-2.5 border-b border-black/5 last:border-0 hover:bg-cream/60 transition"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink-dim truncate">{p.nombre}</p>
                    <p className="text-[11px] text-ink-muted truncate">
                      {p.tipo === "servicios" ? "Servicios" : "Materiales"}{(p.categoria || p.rfc) ? ` · ${p.categoria || p.rfc}` : ""}
                    </p>
                  </div>
                  <span className="hidden sm:block text-right text-xs text-ink-muted tabular-nums">{s?.proyectos || "—"}</span>
                  <span className="hidden sm:block text-right text-xs text-ink-dim tabular-nums">{s && s.acordado > 0 ? formatMonto(s.acordado, "MXN") : "—"}</span>
                  <span className="hidden sm:block text-right text-xs text-ink-dim tabular-nums">{s && s.pagado > 0 ? formatMonto(s.pagado, "MXN") : "—"}</span>
                  <span className={`text-right text-sm font-medium tabular-nums ${s && s.saldo > 0 ? "text-mauve-900" : "text-ink-muted"}`} data-saldo-proveedor={s ? p.id : undefined}>
                    {s ? formatMonto(Math.max(0, s.saldo), "MXN") : "—"}
                  </span>
                </Link>
              );
            })}
        </div>
      )}
    </div>
  );
}
