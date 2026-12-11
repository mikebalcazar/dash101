/* El reparto de peticiones del Worker de dash101 (fase 4).
 *
 * Es la pieza más chica y la más peligrosa de toda la fase: si el prefijo se
 * recorta mal, la app le pide `/s101/salud` a Next —404— o, peor, le manda a
 * la API una ruta con el prefijo pegado. Y si `X-App` no se sobrescribe, la
 * app puede decir que es otra.
 *
 * Esto corre en node, sin red y sin Cloudflare: el enlace de servicio es un
 * doble que devuelve lo que recibió. Lo que pasa contra el Worker de verdad,
 * ya publicado, lo mide `scripts/medir.mjs` desde el corredor de GitHub. Las
 * dos pruebas hacen falta y ninguna sustituye a la otra. */

import { describe, expect, it } from "vitest";
import worker, { conVisitante } from "@/worker/index";

/** El doble de `suite101-api`: cuenta lo que le llegó, no hace nada. */
function apiDoble() {
  const recibidas: Array<{ url: string; app: string | null; metodo: string; cuerpo: string }> = [];
  return {
    recibidas,
    API: {
      async fetch(r: Request): Promise<Response> {
        recibidas.push({
          url: r.url,
          app: r.headers.get("X-App"),
          metodo: r.method,
          cuerpo: r.body ? await r.text() : "",
        });
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
      },
    },
  };
}

const ctx = {} as ExecutionContext;
const pedir = (ruta: string, init?: RequestInit) => new Request(`https://dash101.ejemplo${ruta}`, init);

describe("lo que empieza con /s101 va a la API", () => {
  it("se le quita el prefijo y se le pone X-App: dash101", async () => {
    const api = apiDoble();
    const r = await worker.fetch(pedir("/s101/orgs/demo/cuentas?cuenta_id=c1"), api, ctx);
    expect(r.status).toBe(200);
    expect(api.recibidas).toHaveLength(1);
    expect(api.recibidas[0].url).toBe("https://dash101.ejemplo/orgs/demo/cuentas?cuenta_id=c1");
    expect(api.recibidas[0].app).toBe("dash101");
  });

  it("`/s101` pelón cae en la raíz de la API, no en una ruta vacía", async () => {
    const api = apiDoble();
    await worker.fetch(pedir("/s101"), api, ctx);
    expect(new URL(api.recibidas[0].url).pathname).toBe("/");
  });

  it("la app no decide quién dice ser: X-App se sobrescribe", async () => {
    const api = apiDoble();
    await worker.fetch(pedir("/s101/yo", { headers: { "X-App": "peek101" } }), api, ctx);
    expect(api.recibidas[0].app).toBe("dash101");
  });

  it("un POST llega con su método y su cuerpo enteros", async () => {
    const api = apiDoble();
    await worker.fetch(
      pedir("/s101/auth/codigo", { method: "POST", body: JSON.stringify({ correo: "a@b.c" }), headers: { "Content-Type": "application/json" } }),
      api,
      ctx,
    );
    expect(api.recibidas[0].metodo).toBe("POST");
    expect(api.recibidas[0].cuerpo).toBe('{"correo":"a@b.c"}');
  });
});

describe("lo demás lo atiende Next", () => {
  it("la portada y las pantallas no pasan por la API", async () => {
    for (const ruta of ["/", "/proyectos", "/conciliacion", "/proyectos/abc123", "/fonts/raleway-400.woff2"]) {
      const api = apiDoble();
      const r = await worker.fetch(pedir(ruta), api, ctx);
      expect(await r.text()).toBe(`next atendió ${ruta}`);
      expect(api.recibidas).toHaveLength(0);
    }
  });

  it("una ruta que sólo se parece al prefijo no se desvía", async () => {
    // `/s101cosas` empieza con las mismas letras y NO es la API. Con un
    // `startsWith('/s101')` a secas, esto se habría ido a la API con la ruta
    // `cosas` y nadie lo habría notado hasta ver un 404 raro.
    for (const ruta of ["/s101cosas", "/s1019", "/proyectos/s101"]) {
      const api = apiDoble();
      const r = await worker.fetch(pedir(ruta), api, ctx);
      expect(await r.text()).toBe(`next atendió ${ruta}`);
      expect(api.recibidas).toHaveLength(0);
    }
  });

  /* 2-oct · por el dominio propio de una empresa, la pantalla se entera de
   * cuál es por una cookie que deja el Worker. Sólo con las dos cabeceras
   * que pone la puerta de las empresas; a mano, X-Org-Empresa no vale. */
  describe("la empresa del dominio propio", () => {
    const conPantalla = { ...apiDoble(), ASSETS: { fetch: async () => new Response("<html>dash</html>", { headers: { "Content-Type": "text/html" } }) } };
    it("con las cabeceras de la puerta, la portada deja la cookie s101_org", async () => {
      const r = await worker.fetch(pedir("/", { headers: { "X-Dominio-Empresa": "acme.com", "X-Org-Empresa": "acme", "X-Host-Original": "dash101.acme.com" } }), conPantalla as never, ctx);
      expect(r.headers.get("Set-Cookie")).toContain("s101_org=acme");
      expect(r.headers.get("Set-Cookie")).toContain("SameSite=Lax");
    });
    it("sin X-Dominio-Empresa, X-Org-Empresa a mano no deja nada", async () => {
      const r = await worker.fetch(pedir("/", { headers: { "X-Org-Empresa": "acme" } }), conPantalla as never, ctx);
      expect(r.headers.get("Set-Cookie")).toBeNull();
    });
    it("una empresa con forma rara tampoco", async () => {
      const r = await worker.fetch(pedir("/", { headers: { "X-Dominio-Empresa": "acme.com", "X-Org-Empresa": "<script>" } }), conPantalla as never, ctx);
      expect(r.headers.get("Set-Cookie")).toBeNull();
    });
  });
});

/* 11-dic-2026 · La liga del estado de cuenta: la API anota la ciudad y la
 * huella de quien la abre, y por el service binding no le llega `cf`. El
 * proxy se la pasa, y lo que mande el navegador con esos nombres no cuenta. */
describe("quien abre la liga del estado de cuenta", () => {
  const llega = (ruta: string, cf?: Record<string, unknown>) => {
    const original = new Request(`https://dash.suite101.app/s101${ruta}`, {
      headers: { "CF-Connecting-IP": "203.0.113.7", "X-Visitante-Ciudad": "Inventada", "X-Visitante-Ip": "1.1.1.1" },
    });
    if (cf) Object.defineProperty(original, "cf", { value: cf });
    const r = new Request(`https://api.local${ruta}`, original);
    conVisitante(r, original);
    return r.headers;
  };

  it("en /publico/ pasa la IP real y la ciudad de Cloudflare, no las que mandó el navegador", () => {
    const h = llega("/publico/envios/abc", { city: "Ciudad de México", region: "CDMX", country: "MX" });
    expect(h.get("X-Visitante-Ip")).toBe("203.0.113.7");
    expect(decodeURIComponent(h.get("X-Visitante-Ciudad") ?? "")).toBe("Ciudad de México");
    expect(h.get("X-Visitante-Pais")).toBe("MX");
  });

  it("fuera de /publico/ no pasa nada, y lo inventado se borra", () => {
    const h = llega("/orgs/demo/proyectos");
    expect(h.get("X-Visitante-Ip")).toBeNull();
    expect(h.get("X-Visitante-Ciudad")).toBeNull();
  });
});
