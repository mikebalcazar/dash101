/* El estado de cuenta con liga (API 0.118.0). Mike, 11-dic-2026: «quiero
 * poder tener la opción de enviar estado de cuenta con link (…) y que ese link
 * tenga todos los rastreos posibles», y «en dash hay una lista de todos los
 * links enviados de estado de cuenta abajo del proyecto y cuando doy click
 * sobre uno (…) me abre la lista de log de ese link».
 *
 * Las ligas viven en la API: la liga congela los números del estado de cuenta
 * en el segundo en que se crea, y cada apertura queda en una bitácora que sólo
 * crece. Aquí sólo se piden y se pintan. */

import { pedir } from "./api/cliente";
import { org } from "./fuente";

export type TipoEnvio = "proyecto" | "cliente";

export interface Envio {
  id: string;
  token: string;
  tipo: TipoEnvio;
  proyecto_id: string | null;
  cliente_id: string | null;
  destinatario_nombre: string | null;
  destinatario_correo: string | null;
  creado_en: string;
  revocado_en: string | null;
  n_vistas: number;
  primera_vista: string | null;
  ultima_vista: string | null;
  dispositivos: number;
  impresiones: number;
  desde_pdf: number;
  /** Cuántos segundos, sumados, la tuvieron a la vista. */
  segundos: number;
  ciudades: string[];
}

export interface Apertura {
  id: string;
  en: string;
  tipo_evento: "peticion" | "vista" | "imprimio" | "tiempo";
  origen: "liga" | "pdf";
  huella: string;
  huella_nueva: boolean;
  ciudad: string | null;
  region: string | null;
  pais: string | null;
  navegador: string | null;
  sistema: string | null;
  es_movil: boolean;
  segundos_visible: number | null;
  /** Una petición que no siguió de una vista: un antivirus de correo, casi siempre. */
  robot: boolean;
}

const base = (tipo: TipoEnvio, id: string) => `/orgs/${org()}/${tipo === "proyecto" ? "proyectos" : "clientes"}/${encodeURIComponent(id)}/envios`;

/** La liga completa, en el dominio desde donde se está usando dash. */
export const ligaDe = (token: string) => `${typeof window === "undefined" ? "" : window.location.origin}/v/${token}`;

export const crearEnvio = (tipo: TipoEnvio, id: string, datos: { destinatario_nombre?: string; destinatario_correo?: string }) =>
  pedir<Envio>(base(tipo, id), { method: "POST", body: datos });

export const enviosDe = async (tipo: TipoEnvio, id: string) => (await pedir<{ filas: Envio[] }>(base(tipo, id))).filas;

export const detalleEnvio = (id: string) => pedir<Envio & { aperturas: Apertura[] }>(`/orgs/${org()}/envios/${encodeURIComponent(id)}`);

export const revocarEnvio = (id: string) => pedir<Envio>(`/orgs/${org()}/envios/${encodeURIComponent(id)}/revocar`, { method: "POST" });
