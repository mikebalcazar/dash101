/* La puerta del Worker de dash101.
 *
 * Decisión D1: cada app vive en su propio Worker y le habla a `suite101-api`
 * **desde su mismo origen**, por `/s101/*`, con un *service binding*. No es
 * capricho: la sesión es una cookie `SameSite=None`, y servida desde otro
 * origen es cookie de terceros — Safari la bloquea, o sea todo iPhone. Desde
 * el mismo origen la cookie es propia y no hay CORS que configurar.
 *
 * El proxy pone `X-App`; la interfaz no tiene que mandarlo (aunque lo manda,
 * y aquí se sobrescribe: la app no decide quién dice ser).
 *
 * Lo que no empieza con `/s101/` lo atiende Next, por el Worker que genera
 * OpenNext. */

// Lo genera `opennextjs-cloudflare build`; no está en el repositorio. Sus
// tipos los declara `worker/open-next.d.ts`.
import next from '../.open-next/worker.js';

const PREFIJO = '/s101';

/* Desde el 25-sep-2026 la app vive en su dominio propio (`DOMINIO_PROPIO`, en
 * el wrangler.toml de producción). La dirección de workers.dev SE QUEDA VIVA
 * pero manda para allá (Mike, 25-sep: «redirigir, no apagar»): las ligas que
 * ya se mandaron siguen sirviendo y todos acaban en el dominio. Sólo las
 * lecturas (GET/HEAD) y sólo lo que no es la puerta a la suite: una petición
 * a `/s101/*` desde workers.dev viene de una página que ya se está yendo.
 * Staging no tiene `DOMINIO_PROPIO` y no redirige. */
export function aDominioPropio(req: Request, env: { DOMINIO_PROPIO?: string; DOMINIO_ANTERIOR?: string }, u: URL): Response | null {
  const d = env.DOMINIO_PROPIO;
  /* Sin la «s» (Mike, 30-sep-2026: en un Android nuevo abrió
   * http://quell101.taller101.com y el login con Google contestó
   * origen_no_permitido, porque la API sólo deja volver a https). Cloudflare
   * sirve http tal cual si no se le dice; aquí se le dice: al dominio propio
   * se llega sólo por https. Sólo lecturas: un POST por http no se convierte
   * en GET a escondidas. */
  if (d && u.protocol === 'http:' && u.hostname === d && (req.method === 'GET' || req.method === 'HEAD')) {
    return Response.redirect(`https://${d}${u.pathname}${u.search}`, 301);
  }
  // 11-oct-2026 · y la de taller101.com (DOMINIO_ANTERIOR, acepta varias
  // separadas por comas): la suite se mudó a suite101.app; las ligas viejas
  // siguen sirviendo y acaban aquí, con las mismas reglas que workers.dev.
  const anteriores = String(env.DOMINIO_ANTERIOR || '').split(',').map((s) => s.trim()).filter(Boolean);
  const vieja = u.hostname.endsWith('.workers.dev') || anteriores.includes(u.hostname);
  if (!d || u.hostname === d || !vieja) return null;
  if (req.method !== 'GET' && req.method !== 'HEAD') return null;
  if (u.pathname === PREFIJO || u.pathname.startsWith(PREFIJO + '/')) return null;
  return Response.redirect(`https://${d}${u.pathname}${u.search}`, 301);
}

/** 11-dic-2026 · Para la liga del estado de cuenta (/publico/envios/…): por el
 *  service binding la API no recibe la ciudad de Cloudflare, así que se le
 *  pasa aquí, con la IP para la huella (la API no la guarda). Lo que mande el
 *  navegador con esos nombres se borra primero: no se le cree. */
export function conVisitante(r: Request, original: Request): void {
  for (const k of ['X-Visitante-Ip', 'X-Visitante-Ciudad', 'X-Visitante-Region', 'X-Visitante-Pais']) r.headers.delete(k);
  if (!new URL(r.url).pathname.startsWith('/publico/')) return;
  const cf = (original as Request & { cf?: Record<string, unknown> }).cf ?? {};
  const ip = original.headers.get('CF-Connecting-IP');
  if (ip) r.headers.set('X-Visitante-Ip', ip);
  if (cf.city) r.headers.set('X-Visitante-Ciudad', encodeURIComponent(String(cf.city)));
  if (cf.region) r.headers.set('X-Visitante-Region', encodeURIComponent(String(cf.region)));
  if (cf.country) r.headers.set('X-Visitante-Pais', String(cf.country));
}

/** La cookie con la empresa del dominio propio; la lee lib/fuente.ts. */
export const COOKIE_ORG = 's101_org';

/** La empresa que pide la puerta de las empresas: `X-Org-Empresa`, sólo si
 *  viene con `X-Dominio-Empresa`. Sola, a mano, no vale. */
export function empresaDelDominio(req: Request): string | null {
  const dominio = req.headers.get('X-Dominio-Empresa');
  const org = req.headers.get('X-Org-Empresa');
  return dominio && org && /^[a-z0-9-]{2,40}$/.test(org) ? org : null;
}

export default {
  async fetch(req: Request, env: { API: { fetch: (r: Request) => Promise<Response> }; DOMINIO_PROPIO?: string; DOMINIO_ANTERIOR?: string }, ctx: ExecutionContext): Promise<Response> {
    const u = new URL(req.url);
    const ida = aDominioPropio(req, env, u);
    if (ida) return ida;
    if (u.pathname === PREFIJO || u.pathname.startsWith(PREFIJO + '/')) {
      // `/s101/auth/codigo` → `/auth/codigo`. Un `/s101` pelón va a la raíz.
      u.pathname = u.pathname.slice(PREFIJO.length) || '/';
      const r = new Request(u, req);
      r.headers.set('X-App', 'dash101');
      conVisitante(r, req);
      return env.API.fetch(r);
    }
    /* 2-oct · la empresa del dominio propio. dash101 se construye para UNA
     * empresa (NEXT_PUBLIC_ORG); por dash101.acme.com la puerta de las
     * empresas (puerta/ de la API) manda X-Dominio-Empresa y X-Org-Empresa, y
     * la pantalla —que corre en el navegador— se entera por una cookie del
     * propio origen (`s101_org`), que lib/fuente.ts lee antes que la
     * variable. La suite acota la sesión a esa empresa del otro lado. */
    const empresa = empresaDelDominio(req);
    const respuesta = await next.fetch(req, env, ctx);
    if (!empresa) return respuesta;
    const con = new Response(respuesta.body, respuesta);
    con.headers.append('Set-Cookie', `${COOKIE_ORG}=${encodeURIComponent(empresa)}; Path=/; Secure; SameSite=Lax; Max-Age=86400`);
    return con;
  },
};

// Lo que OpenNext exporte además del `fetch` (Durable Objects de caché, por
// ejemplo) tiene que seguir saliendo de aquí, o wrangler no lo encuentra.
export * from '../.open-next/worker.js';
