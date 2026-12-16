/* dash101 con un navegador de verdad, contra el Worker de STAGING y la org
 * `demo`. Nunca contra `forespot`.
 *
 * Lo pidió el chat de dash101 el 12-sep-2026 (muro, 22:45), por orden de Mike,
 * como lo que tiene que quedar probado antes del corte. Cuatro cosas:
 *
 *   1. Entrar por el propio Worker y que la sesión aguante al cambiar de
 *      pantalla.
 *   2. Que el dinero se pinte en centavos correctos: 80 000 centavos se ven
 *      como $800.00, no como $80 000.
 *   3. La conciliación de punta a punta: una cuenta que cuadra no genera
 *      ajuste, una que no cuadra sí, y el saldo termina igual al real.
 *   4. Sin errores de JavaScript y sin barrido horizontal a 390 × 844.
 *
 * LO PRIMERO QUE ENCONTRÓ
 *
 * La primera vez que corrió, el 12-sep, el login de `dash101-staging` —y el de
 * `dash101` en producción— se estrellaba en el navegador: «Application error:
 * a client-side exception», por `FirebaseError: auth/invalid-api-key`.
 * `lib/firebase.ts` inicializaba Firebase al cargar aunque la fuente fuera la
 * API, y las construcciones del Worker no llevan llave. Nadie lo había visto
 * porque el corredor medía HTML y JSON, no un navegador. Para eso es esto.
 *
 * CÓMO NO MUEVE LOS DATOS DE LA DEMO
 *
 * Las capturas del escaparate salen de «Taller Demo» y sus cifras tienen que
 * cuadrar entre pantallas. Así que aquí NADA se escribe en Taller Demo: el
 * dinero se comprueba leyendo, y la conciliación —que sí escribe ajustes— se
 * hace en una cuenta aparte, «Caja de pruebas», que se crea una sola vez si
 * no existe. Lo que esta prueba ensucia, lo ensucia en su propio patio.
 *
 * LAS CIFRAS ESPERADAS NO ESTÁN ESCRITAS AQUÍ
 *
 * Se leen de la API con la misma galleta del navegador y se calculan como lo
 * hace la app (`saldo_inicial + ingresos − egresos`, en centavos). Así la
 * prueba sigue valiendo cuando dash101 vuelva a sembrar la demo para las
 * capturas, y —lo que importa— comprueba que la pantalla pinta lo que la API
 * dice, no un número que alguien copió a mano.
 *
 * LA PRUEBA SE PRUEBA EN SUS DOS SENTIDOS
 *
 * Cada cosa que se afirma tiene su contrario medido al lado: el número bien
 * está y el número ×100 no está; la cuenta que cuadra no deja ajuste y la que
 * no cuadra sí lo deja; un código bueno entra y uno malo no. Una prueba que
 * sólo sabe decir que sí no prueba nada.
 *
 * UNA SOLA ENTRADA, COMPARTIDA
 *
 * La API no reenvía un código al mismo correo antes de 45 s. Cinco pruebas
 * entrando cada una por su cuenta chocan con eso. Así que entra la primera,
 * guarda la sesión, y las demás arrancan ya adentro. La del código equivocado
 * va al final, para que su petición caiga fuera de la ventana; y si aun así
 * la API pide esperar, espera.
 *
 * DÓNDE CORRE
 *
 * En el corredor, contra `URL_DASH` = la dirección del Worker de staging. En
 * la máquina del chat el navegador no puede hacer HTTPS, así que se corre
 * contra `pruebas/relevo.mjs` (un puente en `127.0.0.1` que reenvía a staging
 * con Node) o contra una construcción local con `next start`.
 *
 *   URL_DASH=http://127.0.0.1:8797 node --test pruebas/navegador.spec.mjs
 */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { chromium } from 'playwright';

/* SI CORRES ESTO DESDE EL CONTENEDOR DE UNA SESIÓN DE CHAT, hazlo contra un
 * `next start` en 127.0.0.1 con NO_PROXY puesto, no contra el Worker: el proxy
 * de salida vuelve a codificar los paréntesis de `_next/static/chunks/app/(app)/…`,
 * Cloudflare contesta 307 a la forma sin codificar, y el navegador entra en un
 * bucle que se ve como «ChunkLoadError» en TODAS las pantallas. No es un
 * defecto de dash101: en un navegador de verdad, y en el corredor de GitHub,
 * las mismas direcciones dan 200. Se midió el 20-sep-2026, en staging y en
 * producción, contra el mismo commit que aquí pasa en verde. */
const URL = (process.env.URL_DASH || 'http://127.0.0.1:8797').replace(/\/$/, '');
const ORG = 'demo';
const CORREO = process.env.CORREO_PRUEBAS || 'prueba.admin@ejemplo.mx';
const CUENTA_PRUEBAS = 'Caja de pruebas';
const AJUSTE = 'ajuste_conciliacion';

const texto = (pag) => pag.evaluate(() => document.body.innerText);
const pesos0 = (centavos) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(centavos / 100);
const pesos2 = (centavos) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(centavos / 100);
const filas = (x) => (Array.isArray(x) ? x : x?.filas ?? []);

/* La lista de la API se queda en 500 filas si no se le pide más, ordenada por
 * fecha de la más vieja a la más nueva. La org demo de staging ya pasó de 500
 * movimientos (cada corrida deja los suyos), y el 30-sep la conciliación
 * escribió su ajuste, la pantalla lo dijo, y la lista sin tope no lo enseñó:
 * quedaba en la fila 501. La app pide `?limite=` con el total (lib/api/
 * cliente.ts); aquí se pide el tope máximo de una vez. */
const TODOS = 'limite=5000';
const movimientosDe = (pag, filtro = '') => api(pag, `/orgs/${ORG}/movimientos?${filtro ? filtro + '&' : ''}${TODOS}`);

let nav;
let estado = null; // la sesión que abre la primera prueba
before(async () => { nav = await chromium.launch(); });
after(async () => { await nav?.close(); });

/* ─────────────── el navegador ─────────────── */

async function pestana(viewport = { width: 1440, height: 900 }, conSesion = false) {
  if (conSesion) assert.ok(estado, 'la primera prueba (entrar) tiene que haber pasado para tener sesión');
  /* `acceptDownloads` explícito: el estado de cuenta baja un .xlsx y esa
   * prueba no puede depender de cuál sea el valor por omisión del día. */
  const ctx = await nav.newContext({ viewport, locale: 'es-MX', acceptDownloads: true, ...(conSesion ? { storageState: estado } : {}) });
  const pag = await ctx.newPage();
  const errores = [];
  pag.on('pageerror', (e) => errores.push(String(e).slice(0, 300)));
  return { ctx, pag, errores };
}

/* La contraseña que esta prueba le pone a la cuenta de staging si no tiene.
 * Lleva el número de la corrida para que dos corridas no se peleen. Nunca
 * corre contra producción. */
const CLAVE = `dash-${process.env.GITHUB_RUN_ID || Date.now()}-sauce`;

/** Desde el 16-sep-2026 la pantalla entra con Google o con contraseña, y el
 *  código quedó como recuperación. Esta prueba entra por ahí —«Olvidé mi
 *  contraseña»— porque es lo único que puede hacer sola: no sabe la contraseña
 *  de nadie, y en staging el código se rellena solo. Si la API pide esperar
 *  para reenviar (`demasiados_intentos`, 45 s), espera y vuelve a pedir una vez. */
async function pedirCodigoConPaciencia(pag, correo) {
  await pag.goto(`${URL}/login`, { waitUntil: 'load' });
  await pag.getByPlaceholder('tu@correo.mx').fill(correo);
  await pag.getByRole('button', { name: 'Continuar' }).click();
  await pag.getByPlaceholder('contraseña').waitFor({ timeout: 15000 });
  for (let intento = 1; intento <= 2; intento++) {
    await pag.getByRole('button', { name: 'No tengo contraseña o la olvidé' }).click();
    const llego = await pag.getByText('Ambiente de pruebas: el código se rellenó solo')
      .waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
    if (llego) return;
    const dice = await texto(pag);
    if (intento === 1 && /intento|espera|demasiad/i.test(dice)) {
      console.log('    (la API pidió esperar para reenviar el código: 46 s)');
      await pag.waitForTimeout(46000);
      continue;
    }
    assert.fail(`no apareció el formulario del código; la pantalla dice: ${dice.slice(0, 200)}`);
  }
}

/** Entra por el propio Worker: correo → contraseña → «Olvidé mi contraseña»
 *  → en staging el código se rellena solo → «Continuar» → si esa cuenta no
 *  tiene contraseña, la pantalla la pide y se pone → /dashboard. Caben las dos
 *  salidas en vez de suponer una: suponerla haría que la prueba fallara o no
 *  según lo que dejó la corrida anterior. */
async function entrar(pag, correo = CORREO) {
  await pedirCodigoConPaciencia(pag, correo);
  await pag.getByRole('button', { name: 'Continuar' }).click();
  const pide = await pag.getByPlaceholder('contraseña nueva').waitFor({ timeout: 8000 }).then(() => true, () => false);
  if (pide) {
    await pag.getByPlaceholder('contraseña nueva').fill(CLAVE);
    await pag.getByPlaceholder('otra vez, de memoria').fill(CLAVE);
    await pag.getByRole('button', { name: 'Guardar y entrar' }).click();
  }
  await pag.waitForURL(/\/dashboard/, { timeout: 30000 });
}

/** Lo mismo que hace la app: la API por `/s101`, desde DENTRO de la página.
 *
 *  No se usa `pag.request`: la galleta de la suite es `Secure`, y el cliente
 *  HTTP de Playwright no la manda por `http://127.0.0.1` aunque el navegador
 *  sí la acepte ahí. Un `fetch` dentro de la página lleva la galleta que
 *  lleva la app, y eso es lo que se quiere medir. `X-App` va porque en una
 *  construcción local el `rewrite` de Next no lo pone; el Worker lo
 *  sobrescribe de todos modos. */
async function api(pag, ruta, { method = 'GET', body } = {}) {
  const { status, cuerpo } = await pag.evaluate(async ([ruta, method, body]) => {
    const r = await fetch(`/s101${ruta}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-App': 'dash101' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'include',
    });
    let cuerpo = null;
    try { cuerpo = await r.json(); } catch { /* no vino JSON */ }
    return { status: r.status, cuerpo };
  }, [ruta, method, body]);
  assert.ok(cuerpo?.ok, `${method} ${ruta} → ${status} ${cuerpo?.error ?? ''} ${JSON.stringify(cuerpo?.detalle ?? '')}`);
  return cuerpo.data;
}

/** `saldo_inicial + ingresos − egresos`, en centavos: la fórmula de la app. */
function saldoCentavos(cuenta, movimientos) {
  let delta = 0;
  for (const m of movimientos) if (m.cuenta_id === cuenta.id) delta += m.tipo === 'ingreso' ? m.monto : -m.monto;
  return cuenta.saldo_inicial + delta;
}

/** La cuenta de pruebas de la empresa demo; se crea una sola vez. La empresa
 *  es una (contrato 0.63.0): la cuenta cuelga de ella sola. */
async function cuentaDePruebas(pag) {
  let cuenta = filas(await api(pag, `/orgs/${ORG}/cuentas`)).find((c) => c.nombre === CUENTA_PRUEBAS);
  if (!cuenta) {
    cuenta = await api(pag, `/orgs/${ORG}/cuentas`, {
      method: 'POST', body: { nombre: CUENTA_PRUEBAS, tipo: 'caja', saldo_inicial: 1000000, moneda: 'MXN' },
    });
  }
  return { cuenta };
}

/** La conciliación pide TODAS las cuentas de la empresa, y la empresa demo
 *  es una (contrato 0.63.0): trae las de la siembra y las de otras pruebas.
 *  A las que no son de esta prueba se les pone lo registrado, para que
 *  cuadren y no dejen ajuste. */
async function cuadrarLasDemas(pag) {
  const escapar = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const c of filas(await api(pag, `/orgs/${ORG}/cuentas`))) {
    if (c.nombre === CUENTA_PRUEBAS) continue;
    // Desde el principio del renglón: «Caja chica» también dice «Caja / Efectivo» (su tipo).
    const fila = pag.getByRole('row', { name: new RegExp(`^${escapar(c.nombre)}`) }).first();
    await fila.getByPlaceholder('cuánto hay').fill((Number(c.saldo ?? c.saldo_inicial) / 100).toFixed(2));
  }
}

/* ═══════════════ 1 · entrar, y que la sesión aguante ═══════════════ */

test('entra por el propio Worker y la sesión aguanta al cambiar de pantalla', async () => {
  const { ctx, pag, errores } = await pestana();
  await entrar(pag);

  const yo = await api(pag, '/yo');
  assert.equal(yo.usuario.correo, CORREO, 'la sesión es de quien entró');
  assert.ok(yo.orgs.some((o) => o.id === ORG), `y es de ${ORG}`);

  for (const ruta of ['/dashboard', '/movimientos', '/cuentas', '/conciliacion', '/flujo', '/equipo']) {
    await pag.goto(`${URL}${ruta}`, { waitUntil: 'load' });
    // El marco de la app cargó cuando la barra de arriba ya dice cuál es la
    // empresa: eso sólo pasa con sesión y con la API contestando.
    await pag.waitForFunction(
      () => {
        const t = (document.querySelector('[data-empresa]')?.textContent ?? '').trim();
        return t.length > 1 && !/Cargando/.test(t);
      },
      null, { timeout: 20000 },
    );
    assert.ok(!pag.url().includes('/login'), `${ruta} no devolvió al login`);
    assert.equal((await api(pag, '/yo')).usuario.correo, CORREO, `${ruta}: la sesión sigue viva`);
  }
  assert.equal((await api(pag, '/yo')).usuario.correo, CORREO, 'la sesión aguantó seis pantallas');

  /* LA EMPRESA ES UNA (Mike, 1-oct): la barra dice cuál es; no hay selector,
   * ni pantalla aparte, ni alta, ni fusión, y la palabra de antes no aparece
   * en ninguna pantalla. */
  assert.equal(await pag.locator('[data-empresa]').count(), 1, 'la barra dice cuál es la empresa');
  assert.equal(await pag.getByRole('button', { name: /Taller Demo|Pruebas de / }).count(), 0, 'y no es un botón para cambiar de nada');
  assert.equal(await pag.getByRole('link', { name: /Crear nuevo negocio|Crear negocio/ }).count(), 0, 'ni ofrece crear otro');
  await pag.goto(`${URL}/negocios`, { waitUntil: 'load' });
  assert.equal(await pag.locator('[data-fusion-de-negocios]').count(), 0, 'la pantalla de negocios ya no existe');
  assert.equal(await pag.getByRole('button', { name: /^Negocios?$/ }).count() + await pag.getByRole('link', { name: /^Negocios?$/ }).count(), 0, 'el menú no trae «Negocio»');
  await pag.goto(`${URL}/settings`, { waitUntil: 'load' });
  await pag.locator('[data-configuracion-empresa]').waitFor({ timeout: 20000 });
  assert.ok(!/[Nn]egocio/.test(await pag.locator('body').innerText()), 'Configuración habla de la empresa, no de un negocio');
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  estado = await ctx.storageState();
  await ctx.close();
});

/* ═══════════════ 2 · el dinero, en centavos correctos ═══════════════ */

test('el dinero se pinta en centavos correctos (Taller Demo, sólo lectura)', async () => {
  const { ctx, pag, errores } = await pestana({ width: 1440, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });

  /* Se lee lo mismo que dash101 enseña: la empresa, por su ruta. */
  const empresa = await api(pag, `/orgs/${ORG}/empresa`);
  assert.equal(empresa?.id, 'empresa', `la empresa ${ORG} tiene su registro`);
  const cuentas = filas(await api(pag, `/orgs/${ORG}/cuentas`));
  const movs = filas(await movimientosDe(pag));
  assert.ok(cuentas.length >= 1 && movs.length >= 1, 'hay cuentas y movimientos que cuadrar');

  const banco = cuentas.find((c) => c.tipo === 'banco') ?? cuentas[0];
  const centavos = saldoCentavos(banco, movs);
  const bien = pesos0(centavos);          // lo que la app tiene que pintar
  const mal = pesos0(centavos * 100);     // lo que pintaría si olvidara dividir
  const capital = pesos0(cuentas.reduce((s, c) => s + saldoCentavos(c, movs), 0));
  console.log(`    ${banco.nombre}: ${centavos} centavos → debe verse «${bien}» y nunca «${mal}»; capital «${capital}»`);

  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  await pag.waitForFunction((b) => document.body.innerText.includes(b), bien, { timeout: 30000 });
  const t = await texto(pag);
  assert.ok(t.includes(bien), `el tablero pinta «${bien}»`);
  assert.ok(t.includes(capital), `y el capital total «${capital}»`);
  assert.ok(!t.includes(mal), `y NO pinta «${mal}» (centavos leídos como pesos)`);

  // En la conciliación se pinta con centavos: $365,000.00 y no $365,000.
  await pag.goto(`${URL}/conciliacion`, { waitUntil: 'load' });
  const exacto = pesos2(centavos);
  await pag.waitForFunction((e) => document.body.innerText.includes(e), exacto, { timeout: 30000 });
  assert.ok((await texto(pag)).includes(exacto), `la conciliación pinta «${exacto}»`);

  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

/* ═══════════════ 3 · la conciliación, de punta a punta ═══════════════ */

test('conciliar: la que cuadra no deja ajuste, la que no cuadra sí, y el saldo termina igual al real', async () => {
  const { ctx, pag, errores } = await pestana({ width: 1440, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  const { cuenta } = await cuentaDePruebas(pag);

  const ajustesDe = async () =>
    filas(await movimientosDe(pag, `cuenta_id=${cuenta.id}`)).filter((m) => m.categoria === AJUSTE);
  const saldoActual = async () => saldoCentavos(cuenta, filas(await movimientosDe(pag, `cuenta_id=${cuenta.id}`)));
  const filaDe = (nombre) => pag.getByRole('row', { name: new RegExp(`^${nombre}`) });
  const esperarEnFila = (nombre, trozo) => pag.waitForFunction(([n, x]) => {
    const r = [...document.querySelectorAll('tr')].find((f) => f.innerText.includes(n));
    return !!r && r.innerText.includes(x);
  }, [nombre, trozo], { timeout: 10000 });

  /* a · cuadra: mismo saldo → «cuadra», «Todo cuadró», cero ajustes nuevos */
  const antes = await ajustesDe();
  const registrado = await saldoActual();

  await pag.goto(`${URL}/conciliacion`, { waitUntil: 'load' });
  await filaDe(CUENTA_PRUEBAS).waitFor({ timeout: 30000 });
  assert.ok((await filaDe(CUENTA_PRUEBAS).innerText()).includes(pesos2(registrado)), `la fila enseña lo registrado: ${pesos2(registrado)}`);
  await filaDe(CUENTA_PRUEBAS).getByPlaceholder('cuánto hay').fill((registrado / 100).toFixed(2));
  await cuadrarLasDemas(pag);
  await esperarEnFila(CUENTA_PRUEBAS, 'cuadra');
  await pag.getByRole('button', { name: 'Conciliar' }).click();
  await pag.getByText('Todo cuadró: no hizo falta ningún ajuste.').waitFor({ timeout: 30000 });

  assert.equal((await ajustesDe()).length, antes.length, 'cuadró: ni un ajuste nuevo');
  assert.equal(await saldoActual(), registrado, 'y el saldo no se movió');

  /* b · no cuadra: $800.00 de menos → ajuste de 80 000 centavos, saldo = real */
  const real = registrado - 80000;
  await pag.goto(`${URL}/conciliacion`, { waitUntil: 'load' });
  await filaDe(CUENTA_PRUEBAS).waitFor({ timeout: 30000 });
  await filaDe(CUENTA_PRUEBAS).getByPlaceholder('cuánto hay').fill((real / 100).toFixed(2));
  await cuadrarLasDemas(pag);
  await esperarEnFila(CUENTA_PRUEBAS, pesos2(80000));
  await pag.getByRole('button', { name: 'Conciliar' }).click();
  await pag.getByText(/1 cuenta quedó ajustada a la realidad; se escaparon \$800\.00/).waitFor({ timeout: 30000 });

  const despues = await ajustesDe();
  assert.equal(despues.length, antes.length + 1, 'no cuadró: exactamente un ajuste nuevo');
  const nuevo = despues.find((m) => !antes.some((a) => a.id === m.id));
  assert.equal(nuevo.tipo, 'egreso', 'el ajuste es un egreso (faltaba dinero)');
  assert.equal(nuevo.monto, 80000, 'de 80 000 centavos: los $800.00 que faltaban');
  assert.equal(await saldoActual(), real, 'y el saldo terminó igual al real');

  console.log(`    ${CUENTA_PRUEBAS}: registrado ${pesos2(registrado)} → real ${pesos2(real)} → ajuste ${nuevo.tipo} ${nuevo.monto} centavos`);
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

/* ═══════════════ 4 · en un celular ═══════════════ */

test('a 390×844 no hay barrido horizontal ni errores de JavaScript', async () => {
  const { ctx, pag, errores } = await pestana({ width: 390, height: 844 }, true);
  for (const ruta of ['/dashboard', '/movimientos', '/cuentas', '/conciliacion', '/ordenes', '/ordenes/nueva', '/ordenes/buzon', '/fiscal', '/fiscal/pendientes', '/fiscal/facturas', '/fiscal/ligar', '/fiscal/impuestos', '/fiscal/estado', '/fiscal/nueva', '/fiscal/sat', '/fiscal/ajustes', '/inversion', '/inversion/rondas', '/inversion/rondas/nueva', '/inversion/prestamos', '/inversion/prestamos/nuevo', '/inversion/inversionistas', '/inversion/ajustes']) {
    await pag.goto(`${URL}${ruta}`, { waitUntil: 'load' });
    await pag.waitForTimeout(1500);
    const m = await pag.evaluate(() => ({ ancho: document.documentElement.scrollWidth, ventana: window.innerWidth }));
    assert.ok(m.ancho <= m.ventana + 1, `${ruta}: cero barrido horizontal (${m.ancho} vs ${m.ventana})`);
  }
  /* 8-dic-2026, Mike: «En el teléfono no se despliega bien. No se ve el campo
   * del número a conciliar y los montos abajo se salen de sus recuadros». El
   * campo de lo real se ve completo dentro de la pantalla. */
  await pag.goto(`${URL}/conciliacion`, { waitUntil: 'load' });
  const real = pag.getByPlaceholder('cuánto hay').first();
  await real.waitFor({ timeout: 20000 });
  const caja = await real.boundingBox();
  assert.ok(caja && caja.width >= 150 && caja.x + caja.width <= 390, `el campo de lo real cabe en la pantalla (${JSON.stringify(caja)})`);
  for (const r of await pag.evaluate(() => [...document.querySelectorAll('p.tabular-nums')].map((e) => ({ t: e.textContent, sobra: e.scrollWidth - e.clientWidth })))) {
    assert.ok(r.sobra <= 1, `«${r.t}» cabe en su recuadro`);
  }

  /* El inicio en el teléfono (Mike, 30-sep-2026): el contenido ocupa la
   * pantalla y el balance por proyecto va en tarjetas apiladas, no en tabla. */
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  await pag.locator('[data-tarjeta="reembolsos-pendientes"]').waitFor({ timeout: 20000 });
  const anchoMain = await pag.evaluate(() => document.querySelector('main').clientWidth);
  assert.ok(anchoMain >= 300, `en el teléfono el contenido ocupa la pantalla (main mide ${anchoMain} px)`);
  const tarjetas = pag.locator('[data-balances="tarjetas"]');
  if (await tarjetas.count()) {
    assert.ok(await tarjetas.isVisible(), 'el balance por proyecto va en tarjetas apiladas');
    assert.ok(await pag.locator('table').first().isHidden(), 'y la tabla se esconde en el teléfono');
  }
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

/* ═══════════════ 5 · una compra de punta a punta, desde el celular ═══════════════
 *
 * Es el recorrido que pidió el encargo de órdenes (19-sep): pedir una compra
 * a 390 × 844 con foto adjunta, pagarla, y que quien la pidió vea el cambio.
 *
 * Aquí lo pide y lo paga la MISMA cuenta —es la única que esta prueba sabe
 * abrir— y por eso «ve el cambio» se comprueba en Mis compras. Que un miembro
 * no pueda ver las órdenes de otro ni abrir el buzón se mide en el servidor,
 * en `pruebas/ordenes.spec.ts` de suite101-api, que es donde se decide.
 *
 * Todo pasa en «Pruebas de navegador», no en Taller Demo: esto SÍ escribe
 * —una orden y un egreso— y las cifras de la demo son las de las capturas. */

// Un PNG de 1×1 transparente: lo mínimo que prueba que el archivo sube, se
// registra y se pinta. Una foto de verdad no mediría nada más.
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

test('pedir una compra desde el celular, pagarla, y que el que la pidió lo vea', async () => {
  const { ctx, pag, errores } = await pestana({ width: 390, height: 844 }, true);

  // Primero la página: `api()` habla por `/s101`, que es una ruta relativa, y
  // sin una página abierta no hay contra qué resolverla.
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  const { cuenta } = await cuentaDePruebas(pag);

  // Quien paga es una etiqueta, y la reparte el dueño: esta cuenta es admin
  // de `demo`, no dueña, así que NO puede ponérsela sola —eso lo revisa el
  // servidor—. Se la deja puesta `scripts/sembrar-demo.mjs`, que entra como
  // superadmin. Si el buzón no abre, eso es lo que falta.
  const buzon = await pag.evaluate(async () => (await fetch('/s101/orgs/demo/ordenes/buzon', {
    headers: { 'X-App': 'dash101' }, credentials: 'include',
  })).status);
  assert.equal(buzon, 200, 'esta cuenta puede pagar (si no: node scripts/sembrar-demo.mjs)');

  // ── pedirla ──
  await pag.goto(`${URL}/ordenes/nueva`, { waitUntil: 'load' });
  await pag.getByLabel('Cuánto es (total, con IVA si lleva)').fill('1160');
  await pag.getByLabel('Qué se compra').fill('Triplay del navegador');
  await pag.getByPlaceholder('Nombre del proveedor').fill('Maderas del navegador');
  await pag.setInputFiles('#archivo', { name: 'cotizacion.png', mimeType: 'image/png', buffer: PNG_1PX });

  // El desglose se propone solo, y es lo que se va a guardar.
  assert.equal(await pag.getByLabel('Subtotal').inputValue(), '1000', 'el subtotal propuesto');
  assert.equal(await pag.getByLabel('IVA', { exact: true }).inputValue(), '160', 'y el IVA');

  await pag.getByRole('button', { name: 'Pedir la compra' }).click();
  // `/ordenes/nueva` también casa con «/ordenes/algo»: hay que esperar a que
  // deje de ser la pantalla del formulario.
  await pag.waitForURL((u) => /\/ordenes\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/nueva'), { timeout: 30000 });
  /* Se espera a que la orden SE PINTE, no un segundo fijo: el 8-oct staging
   * tardó más que eso y la prueba leyó «Cargando…» en vez del folio —salió
   * roja sin que nada estuviera mal, y detuvo una publicación—. */
  await pag.getByText(/OC-\d+/).first().waitFor({ timeout: 30000 });
  const dice = await texto(pag);
  assert.match(dice, /OC-\d+/, 'la orden trae folio');
  assert.match(dice, /\$1,160\.00/, 'el total en PESOS, no en centavos');
  assert.ok(!/116000/.test(dice), 'y en ningún lado se asoman los centavos crudos');
  assert.match(dice, /En el buzón/, 'cae directa al buzón, sin autorización previa');
  const folio = dice.match(/OC-\d+/)[0];
  const idOrden = pag.url().split('?')[0].split('/').pop();

  // 0.67.0 · Mike, 5-oct: «ahí mismo en la orden aparezcan los datos
  // bancarios o de pago del proveedor». Éste se escribió a mano, así que no
  // hay cuenta de dónde, y la pantalla lo dice en vez de quedarse callada.
  assert.match(dice, /Para pagarle/i, 'la orden trae el bloque «Para pagarle» (el título va en mayúsculas por CSS)');
  assert.match(dice, /no está dado de alta en Proveedores/, 'y con un proveedor escrito a mano dice que no hay cuenta');

  // La cotización subió y se pinta.
  assert.equal(await pag.locator('img[alt="cotizacion.png"]').count(), 1, 'la cotización se ve');

  // ── pagarla ──
  await pag.getByRole('button', { name: 'Pagar', exact: true }).click();
  await pag.getByLabel('De qué cuenta sale').selectOption(cuenta.id);
  await pag.getByRole('button', { name: 'Registrar el pago' }).click();
  await pag.getByText(/Pagada\./).waitFor({ timeout: 30000 });

  // ── y el egreso quedó, por el monto exacto y una sola vez ──
  const movs = filas(await movimientosDe(pag, `cuenta_id=${cuenta.id}`));
  const suyos = movs.filter((m) => (m.descripcion || '').includes(folio));
  assert.equal(suyos.length, 1, 'un solo egreso, no dos');
  assert.equal(suyos[0].tipo, 'egreso');
  assert.equal(suyos[0].monto, 116000, 'por 116 000 centavos, que son los $1,160.00');

  // ── en Compras: por pagar arriba, pagadas abajo y plegadas (Mike, 1-oct y 7-dic), y ahí está ──
  await pag.goto(`${URL}/ordenes`, { waitUntil: 'load' });
  const pagadas = pag.locator('[data-seccion="pagadas"]');
  await pagadas.waitFor({ timeout: 15000 });
  assert.equal(await pagadas.evaluate((d) => d.open), false, 'las pagadas llegan plegadas');
  await pagadas.locator('summary').click();
  await pagadas.locator(`[data-orden="${idOrden}"]`).waitFor({ timeout: 15000 });
  const lista = await texto(pag);
  assert.ok(lista.indexOf('Por pagar') < lista.indexOf('Pagadas'), 'por pagar va arriba de pagadas');
  assert.ok(!/El buzón de lo que hay por pagar/.test(lista), 'y ya no hay que entrar a un buzón aparte');

  console.log(`    ${folio}: pedida a 390×844 con foto, pagada de ${CUENTA_PRUEBAS}, egreso de 116000 centavos`);
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

/* ═══════════════ 5a · para pagarle (0.67.0) ═══════════════
 *
 * Mike, 5-oct: «en las órdenes de compra, ahí mismo en la orden (desde dash)
 * aparezcan los datos bancarios o de pago del proveedor para hacer ese
 * pago». La compra de la demo a Maderas del Sur, que sembrar-demo deja con
 * su cuenta: la orden enseña alias, banco, la CLABE en grupos que se leen,
 * a nombre de quién, y el botón para copiarla. */
test('la orden a un proveedor dado de alta trae su cuenta para pagarle, con la CLABE legible y «Copiar»', async () => {
  const { ctx, pag, errores } = await pestana({ width: 390, height: 844 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  const buzon = await pag.evaluate(async () => (await fetch('/s101/orgs/demo/ordenes/buzon', {
    headers: { 'X-App': 'dash101' }, credentials: 'include',
  })).json());
  const oc = (buzon.data?.filas || []).find((f) => f.proveedor_nombre === 'Maderas del Sur');
  assert.ok(oc, 'hay una compra a Maderas del Sur en el buzón (si no: node scripts/sembrar-demo.mjs)');

  await pag.goto(`${URL}/ordenes/${oc.id}`, { waitUntil: 'load' });
  const bloque = pag.locator('[data-para-pagarle]');
  await bloque.waitFor({ timeout: 30000 });
  const dice = await bloque.innerText();
  assert.match(dice, /Para pagarle/i, 'el título (en mayúsculas por CSS)');
  assert.match(dice, /Maderas del Sur/, 'el proveedor');
  assert.match(dice, /Principal · Banorte/, 'la cuenta con su alias y su banco');
  assert.match(dice, /\d{3} \d{3} \d{11} \d/, 'la CLABE en grupos que se leen');
  assert.match(dice, /A nombre de Maderas del Sur SA de CV/, 'y a nombre de quién');
  assert.equal(await bloque.locator('button', { hasText: 'Copiar' }).count(), 1, 'con su botón para copiarla');
  assert.ok(!/no está dado de alta/.test(dice), 'y no dice que falta el proveedor');

  console.log(`    ${oc.folio}: «Para pagarle» con la cuenta de Maderas del Sur a 390×844`);
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

/* ═══════════════ 5b · un reembolso, de punta a punta (0.47.0) ═══════════════
 *
 * Mike, 28-sep: «que el trabajador pueda pedir reembolsos y en dash le
 * aparezcan (similar a las Órdenes de compra) (…) en el buzón (…) una pestaña
 * (…) de reembolsos pendientes (…) y debe de estar también el total de
 * reembolsos pendientes en la pantalla inicial junto con los otros totales».
 * Se camina eso: pedirlo, verlo en la tarjeta del inicio, en la pestaña del
 * buzón, pagarlo, y que el egreso salga como reembolso a la persona. */
test('pedir un reembolso, verlo en el inicio y en su pestaña del buzón, y pagarlo', async () => {
  const { ctx, pag, errores } = await pestana({ width: 390, height: 844 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  const { cuenta } = await cuentaDePruebas(pag);

  // ── pedirlo, desde la liga del botón «Pedir un reembolso» ──
  await pag.goto(`${URL}/ordenes/nueva?tipo=reembolso`, { waitUntil: 'load' });
  await pag.locator('[data-tipo="reembolso"][aria-checked="true"]').waitFor({ timeout: 15000 });
  await pag.getByLabel('Cuánto pagaste (total, con IVA si lleva)').fill('850');
  await pag.getByLabel('Qué compraste').fill('Gasolina del navegador');
  await pag.getByLabel('Con factura').uncheck();
  // 0.92.0 · A qué cuenta se me regresa: la primera vez se pide; si esta
  // cuenta ya la dio en otra corrida, sale la guardada y la forma no.
  // 0.99.0 · Y se firma: queda en su expediente de roster.
  await pag.locator('[data-cuenta-reembolso]').waitFor({ timeout: 15000 });
  if (await pag.locator('[data-cuenta-forma]').count()) {
    await pag.getByLabel('CLABE (18 dígitos; se revisa que cuadre)').fill('012 180 01562178859 4');
    await pag.getByLabel('Banco').fill('BBVA');
    await pag.getByLabel('A nombre de').fill('Navegador de Pruebas');
    // 0.99.0 · Se firma que la cuenta es suya: un trazo sobre el recuadro.
    const lienzo = pag.locator('[data-firma]');
    await lienzo.scrollIntoViewIfNeeded();
    const caja = await lienzo.boundingBox();
    await pag.mouse.move(caja.x + 20, caja.y + caja.height / 2);
    await pag.mouse.down();
    for (let i = 1; i <= 20; i++) await pag.mouse.move(caja.x + 20 + i * 12, caja.y + caja.height / 2 + (i % 2 ? -14 : 14));
    await pag.mouse.up();
  } else {
    assert.equal(await pag.locator('[data-cuenta-guardada]').count(), 1, 'o la cuenta guardada');
  }
  await pag.getByRole('button', { name: 'Pedir el reembolso' }).click();
  await pag.waitForURL((u) => /\/ordenes\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/nueva'), { timeout: 30000 });
  await pag.waitForTimeout(1000);
  let dice = await texto(pag);
  assert.match(dice, /RE-\d+/, 'folio de reembolso');
  assert.match(dice, /Reembolso/, 'marcado como reembolso');
  assert.match(dice, /\$850\.00/, 'en pesos');
  const folio = dice.match(/RE-\d+/)[0];
  // `URL` aquí es la dirección de la app, no el constructor: se lee a mano.
  const id = pag.url().replace(/[?#].*$/, '').split('/').pop();

  // ── el inicio lo cuenta y lo resta ──
  // La cifra se compara contra lo que dice la API, no
  // contra $850 a secas: una corrida anterior que se haya caído a la mitad
  // deja su reembolso en el buzón, y la tarjeta los suma todos (que es lo
  // correcto). Los enteros de pesos, que es como se pinta el inicio.
  const enteros = (t) => t.replace(/[^\d]/g, '');
  const resumen = await api(pag, `/orgs/${ORG}/ordenes/resumen`);
  assert.ok(resumen.reembolsos.total >= 85000, 'la API ya cuenta el reembolso');
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  const tarjeta = pag.locator('[data-tarjeta="reembolsos-pendientes"]');
  await tarjeta.waitFor({ timeout: 20000 });
  const pendientes = await tarjeta.innerText();
  assert.match(pendientes, /Reembolsos pendientes/);
  const cifra = (pendientes.match(/\$[\d,]+/) || [''])[0];
  assert.equal(enteros(cifra), String(Math.round(resumen.reembolsos.total / 100)),
    'el total de reembolsos pendientes está en el inicio, en pesos, y es el de la API');
  assert.match(await texto(pag), /− reembolsos pendientes/, 'y el capital total dice que los resta');

  // ── la pestaña del buzón ──
  await tarjeta.click();
  await pag.waitForURL((u) => u.pathname.endsWith('/ordenes/buzon'), { timeout: 20000 });
  await pag.locator('[data-pestana="reembolso"][aria-selected="true"]').waitFor({ timeout: 20000 });
  // El renglón ya no escribe el folio (7-dic: monto, ícono, a quién, proyecto, fecha): se busca por la orden.
  await pag.locator(`[data-orden="${id}"]`).first().waitFor({ timeout: 20000 });
  const total = await pag.locator('[data-total="reembolso"]').innerText();
  assert.equal(enteros(total), String(resumen.reembolsos.total), 'la pestaña suma sus reembolsos (en pesos con centavos)');
  await pag.locator('[data-pestana="compra"]').click();
  await pag.locator('[data-pestana="compra"][aria-selected="true"]').waitFor({ timeout: 20000 });
  assert.equal(await pag.locator(`[data-orden="${id}"]`).count(), 0, 'y en la de compras no está');

  // ── el menú dice «Compras», el circulito cuenta y el buzón está en el inicio (30-sep-2026) ──
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  /* El menú se pinta cuando la sesión ya cargó, no con la página: se espera
   * al botón y no se cuenta a ciegas (corrida 36774222077: 0 de 1). */
  await pag.locator('aside button[title="Compras"]').waitFor({ timeout: 20000 });
  assert.equal(await pag.locator('aside button[title="Compras"]').count(), 1, 'el menú dice «Compras» a secas');
  assert.equal(await pag.locator('aside button[title="Compras y reembolsos"]').count(), 0, 'y ya no «Compras y reembolsos»');
  const globo = pag.locator('[data-pendientes]');
  await globo.waitFor({ timeout: 20000 });
  /* Se compara contra la API en ESTE momento: lo que otras corridas dejen
   * en el buzón cuenta igual. Si no cuadra, el mensaje dice qué empresa tiene
   * la pantalla, para no adivinar. */
  const ahora = await api(pag, `/orgs/${ORG}/ordenes/resumen`);
  const cuantos = ahora.compras.cuantas + ahora.reembolsos.cuantas;
  const enPantalla = (await pag.locator('[data-empresa]').innerText()).trim();
  assert.equal(await globo.innerText(), String(cuantos),
    `el circulito de Compras cuenta las órdenes sin pagar de la empresa (pantalla: «${enPantalla}»)`);
  const seccion = pag.locator('[data-seccion="por-pagar"]');
  await seccion.waitFor({ timeout: 20000 });
  /* El inicio enseña las 8 que vencen primero. La empresa demo es una
   * (0.63.0) y carga con las compras de la siembra y lo que otras corridas
   * dejan, así que el reembolso nuevo puede quedar en el «y N más». */
  const enInicio = await seccion.innerText();
  assert.ok(await seccion.locator(`[data-orden="${id}"]`).count() === 1 || /Y \d+ más en el buzón/.test(enInicio),
    'el buzón del inicio trae el reembolso por pagar, o dice que hay más en el buzón');

  // ── pagarlo, con los mismos botones ──
  await pag.goto(`${URL}/ordenes/${id}`, { waitUntil: 'load' });
  // 0.92.0 · Quien paga ve a qué cuenta: «Para reembolsarle» con la CLABE
  // legible y «Copiar», en vez de la ficha de un proveedor.
  await pag.locator('[data-para-reembolsarle]').waitFor({ timeout: 20000 });
  const paraReembolsar = await pag.locator('[data-para-reembolsarle]').innerText();
  assert.match(paraReembolsar, /012 180 01562178859 4/, 'la CLABE de quien pidió, legible');
  assert.match(paraReembolsar, /Copiar/, 'con «Copiar»');
  assert.equal(await pag.locator('[data-para-pagarle]').count(), 0, 'y sin la ficha de un proveedor');
  await pag.getByRole('button', { name: 'Pagar', exact: true }).click();
  await pag.getByLabel('De qué cuenta sale').selectOption(cuenta.id);
  /* 8-dic: Mike pega la captura de la transferencia con Ctrl+V sin picarle a
   * nada («no me deja pegar la imagen nada más y que se adjunte»). Se pega
   * sobre la página, no sobre el área del comprobante. */
  await pag.evaluate(() => {
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([png], 'transferencia.png', { type: 'image/png' }));
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await pag.getByText(/transferencia\.png · \d+ B/).waitFor({ timeout: 5000 });
  assert.equal(await pag.locator('img[alt="Vista previa de transferencia.png"]').count(), 1, 'pegada en la página, queda de comprobante y se ve');
  await pag.getByRole('button', { name: 'Registrar el pago' }).click();
  await pag.getByText(/Pagada\./).waitFor({ timeout: 30000 });

  const movs = filas(await movimientosDe(pag, `cuenta_id=${cuenta.id}`));
  const suyos = movs.filter((m) => (m.descripcion || '').includes(folio));
  assert.equal(suyos.length, 1, 'un solo egreso');
  assert.equal(suyos[0].tipo, 'egreso', 'es salida de dinero');
  assert.equal(suyos[0].categoria, 'reembolso', 'registrado como reembolso, no como compra');
  assert.equal(suyos[0].monto, 85000);

  // ── pagada, sale del buzón del inicio y el movimiento lleva a su orden ──
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  await pag.locator('[data-tarjeta="reembolsos-pendientes"]').waitFor({ timeout: 20000 });
  const seccionDespues = pag.locator('[data-seccion="por-pagar"]');
  if (await seccionDespues.count()) assert.equal(await seccionDespues.locator(`[data-orden="${id}"]`).count(), 0, 'pagada, ya no está en el buzón del inicio');
  await pag.goto(`${URL}/movimientos`, { waitUntil: 'load' });
  const liga = pag.locator(`[data-orden-de="${suyos[0].id}"]`);
  await liga.waitFor({ timeout: 20000 });
  await liga.click();
  await pag.waitForURL((u) => u.pathname.endsWith(`/ordenes/${id}`), { timeout: 20000 });
  // La orden se pide al llegar: se espera a que diga «Pagada», no se lee el «Cargando…» (corrida 36777167927).
  await pag.getByText(/Pagada/).first().waitFor({ timeout: 20000 });
  assert.match(await texto(pag), /Pagada/, 'desde el movimiento se llega a la orden, ya pagada, con su historia');

  const despues = await api(pag, `/orgs/${ORG}/ordenes/resumen`);
  assert.equal(resumen.reembolsos.total - despues.reembolsos.total, 85000, 'pagado, ya no está pendiente');
  // Lo que otras corridas hayan dejado en el buzón se paga
  // aquí, para que el siguiente recorrido arranque limpio.
  const sobrantes = filas(await api(pag, `/orgs/${ORG}/ordenes/buzon?tipo=reembolso`));
  for (const o of sobrantes) await api(pag, `/orgs/${ORG}/ordenes/${o.id}/pagar`, { method: 'POST', body: { cuenta_id: cuenta.id } });
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  await tarjeta.waitFor({ timeout: 20000 });
  assert.match(await tarjeta.innerText(), /\$0\b/, 'con todo pagado, el inicio dice cero');

  console.log(`    ${folio}: pedido, visto en el inicio y en su pestaña, pagado como reembolso (${sobrantes.length} sobrantes pagados)`);
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

/* ═══════════════ 6 · dar de alta un cliente sin salirse del proyecto ═══════
 *
 * Lo pidió Mike el 20-sep: antes, para crear un proyecto de un cliente nuevo
 * había que irse a Clientes, crearlo y volver a empezar el formulario. Aquí
 * se mide lo que de verdad importa: que el cliente nuevo quede escogido sin
 * salirse, y que al escribir un nombre que ya existe la pantalla pregunte
 * «¿no te refieres a éste?» en vez de crear el duplicado callada. */

const CLIENTE_PRUEBAS = 'Cliente de navegador';

/* ═══════════════ accionistas: alta y retiro desde el celular ═══════════════ */

test('accionistas a 390×844: se da de alta uno, se le registra un retiro, y queda como egreso con su categoría', async () => {
  const { ctx, pag, errores } = await pestana({ width: 390, height: 844 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  const { cuenta } = await cuentaDePruebas(pag);

  const nombre = `Socio del navegador ${Date.now().toString(36)}`;
  await pag.goto(`${URL}/accionistas`, { waitUntil: 'load' });
  await pag.getByRole('button', { name: 'Nuevo accionista' }).waitFor({ timeout: 30000 });
  await pag.getByRole('button', { name: 'Nuevo accionista' }).click();
  await pag.getByPlaceholder('Nombre completo').fill(nombre);
  await pag.getByLabel('Participación %').fill('25');
  await pag.getByRole('button', { name: 'Dar de alta', exact: true }).click();
  const tarjeta = pag.locator(`[data-accionista="${nombre}"]`);
  await tarjeta.waitFor({ timeout: 30000 });
  assert.match(await tarjeta.innerText(), /25% de participación/, 'la tarjeta enseña la participación');
  assert.equal(await tarjeta.getAttribute('data-baja'), null, 'y está activo');

  // El retiro: $1,234.50 de la caja de pruebas.
  await tarjeta.getByRole('button', { name: 'Registrar retiro' }).click();
  await tarjeta.getByLabel('Monto').fill('1234.5');
  await tarjeta.getByLabel('De qué cuenta sale').selectOption(cuenta.id);
  await tarjeta.getByLabel('Concepto').fill('Retiro del navegador');
  await tarjeta.getByRole('button', { name: 'Registrar el retiro' }).click();
  await pag.waitForFunction(([n]) => document.querySelector(`[data-accionista="${n}"] [data-retirado]`)?.getAttribute('data-retirado') === '1234.5', [nombre], { timeout: 30000 });
  assert.match(await tarjeta.innerText(), /\$1,234\.50/, 'el retirado en pesos, con centavos');
  const lista = await pag.locator('[data-retiros]').innerText();
  assert.ok(lista.includes(nombre) && /−\$1,234\.50/.test(lista) && lista.includes('Retiro del navegador'), 'el retiro sale en la lista de abajo con su concepto');

  // Y en la API es un egreso con la categoría y la contraparte que lo apartan.
  const movs = filas(await movimientosDe(pag, `cuenta_id=${cuenta.id}`));
  const retiro = movs.find((m) => m.contraparte_nombre === nombre);
  assert.ok(retiro, 'el movimiento existe');
  assert.equal(retiro.tipo, 'egreso');
  assert.equal(retiro.monto, 123450, 'en centavos');
  assert.equal(retiro.categoria, 'retiro_utilidades');
  assert.equal(retiro.contraparte_tipo, 'accionista');
  assert.equal(retiro.descripcion, 'Retiro del navegador');

  const m = await pag.evaluate(() => ({ ancho: document.documentElement.scrollWidth, ventana: window.innerWidth }));
  assert.ok(m.ancho <= m.ventana, `sin barrido horizontal a 390: ${m.ancho} ≤ ${m.ventana}`);

  // Se da de baja y no desaparece: queda en «dados de baja» con lo retirado.
  await tarjeta.getByRole('button', { name: `Dar de baja a ${nombre}` }).click();
  await pag.getByRole('button', { name: /dado de baja|dados de baja/ }).waitFor({ timeout: 30000 });
  await pag.getByRole('button', { name: /dado de baja|dados de baja/ }).click();
  const baja = pag.locator(`[data-accionista="${nombre}"][data-baja]`);
  await baja.waitFor({ timeout: 30000 });
  assert.match(await baja.innerText(), /\$1,234\.50/, 'lo retirado sigue en su renglón');

  console.log(`    ${nombre}: alta a 390×844, retiro de 123450 centavos de ${CUENTA_PRUEBAS}, baja sin perder el retirado`);
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('se da de alta un cliente desde «nuevo proyecto», y avisa del parecido', async () => {
  const { ctx, pag, errores } = await pestana({ width: 1280, height: 900 }, true);
  // Primero la página: `api()` habla por `/s101`, que es relativo, y sin una
  // página abierta no hay contra qué resolverlo.
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });

  await pag.goto(`${URL}/proyectos/nuevo`, { waitUntil: 'load' });
  // 19-nov-2026: primero pregunta si es nuevo o ya existe.
  await pag.locator('[data-es-nuevo-o-existe]').waitFor({ timeout: 20000 });
  await pag.getByRole('button', { name: /Es un proyecto nuevo/ }).click();
  await pag.getByLabel('Cliente').waitFor({ timeout: 20000 });
  await pag.waitForTimeout(1000);

  const yaEsta = (await pag.getByLabel('Cliente').innerText()).includes(CLIENTE_PRUEBAS);

  await pag.getByLabel('Cliente').selectOption('__nuevo__');
  await pag.getByPlaceholder('Nombre o razón social').fill(
    // Con minúsculas y sin acentos a propósito: así se prueba que el parecido
    // se busca como lo guarda la suite, no comparando texto tal cual.
    yaEsta ? CLIENTE_PRUEBAS.toLowerCase() : CLIENTE_PRUEBAS,
  );
  await pag.getByRole('button', { name: 'Guardar cliente' }).click();

  if (yaEsta) {
    // Ya existía: tiene que preguntar antes de crear otro igual.
    await pag.getByText(/¿No te refieres a/).waitFor({ timeout: 15000 });
    // `.first()`: la empresa demo junta lo de antes (0.63.0) y puede traer
    // dos clientes con este nombre; con uno basta para medir el aviso.
    await pag.getByRole('button', { name: new RegExp(`Usar ${CLIENTE_PRUEBAS}`) }).first().click();
  }

  await pag.waitForTimeout(2000);
  const escogido = await pag.getByLabel('Cliente').inputValue();
  assert.ok(escogido && escogido !== '__nuevo__', 'el cliente quedó escogido en el desplegable');
  const nombreEscogido = await pag.getByLabel('Cliente').evaluate((s) => s.selectedOptions[0]?.textContent);
  assert.match(nombreEscogido || '', new RegExp(CLIENTE_PRUEBAS, 'i'), 'y es el que se acaba de dar de alta');

  console.log(`    cliente «${nombreEscogido}» ${yaEsta ? 'reusado por parecido' : 'creado'} sin salirse del proyecto`);
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

/* Mike, 19-nov-2026: «oculta de la pantalla de proyectos en dash todos los
 * proyectos que aún no tienen conceptos de cobro. Cuando ponga en crear nuevo
 * proyecto, pregunta si es nuevo o es alguno de los que ya están en la base».
 * Un proyecto sin conceptos no sale en la lista y sí sale en «Ya existe», con
 * liga a su página. */
/* 20-nov-2026 · Mike: «Cuando creo un proyecto nuevo en dash ACTIVO, no
 * aparece (…) necesito que sí aparezca cuando lo marque como activo», «así
 * puedo agregar ya los conceptos a cobrar» y «hacer el primer movimiento de
 * un proyecto nuevo desde la misma ventana de proyecto». Planeando no sale. */
test('20-nov: un proyecto activo sale aunque no tenga conceptos, planeando no; y el cobro se registra desde el proyecto', async () => {
  const { ctx, pag, errores } = await pestana({ width: 1280, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  let cliente = filas(await api(pag, `/orgs/${ORG}/clientes`)).find((c) => c.nombre === CLIENTE_PRUEBAS);
  if (!cliente) cliente = await api(pag, `/orgs/${ORG}/clientes`, { method: 'POST', body: { nombre: CLIENTE_PRUEBAS } });
  const sufijo = Date.now().toString(36).slice(-5);
  const activo = await api(pag, `/orgs/${ORG}/proyectos`, { method: 'POST', body: { nombre: `Activo sin conceptos ${sufijo}`, cliente_id: cliente.id, estado: 'activo' } });
  const planeando = await api(pag, `/orgs/${ORG}/proyectos`, { method: 'POST', body: { nombre: `Planeando ${sufijo}`, cliente_id: cliente.id, estado: 'planeando' } });
  try {
    await pag.goto(`${URL}/proyectos`, { waitUntil: 'load' });
    await pag.getByRole('heading', { name: 'Proyectos' }).waitFor({ timeout: 20000 });
    await pag.locator(`[data-saldo-proyecto="${activo.id}"]`).waitFor({ timeout: 20000 });
    assert.match(await pag.locator(`[data-saldo-proyecto="${activo.id}"]`).innerText(), /Por cargar/, 'el activo sale, con el saldo por cargar');
    assert.equal(await pag.getByText(`Planeando ${sufijo}`).count(), 0, 'el planeando no sale en la lista');
    assert.ok(await pag.locator('[data-proyectos-ocultos]').count() > 0, 'y la lista dice cuántos no enseña');

    await pag.goto(`${URL}/proyectos/nuevo`, { waitUntil: 'load' });
    await pag.locator('[data-es-nuevo-o-existe]').waitFor({ timeout: 20000 });
    await pag.getByRole('button', { name: /Ya existe/ }).click();
    await pag.getByLabel('Buscar proyecto').fill(`planeando ${sufijo}`);
    const liga = pag.locator(`[data-proyecto-existente="${planeando.id}"]`);
    await liga.waitFor({ timeout: 10000 });
    assert.match(await liga.getAttribute('href'), new RegExp(`/proyectos/${planeando.id}$`), 'el planeando se encuentra en «Ya existe»');

    await pag.goto(`${URL}/proyectos/${activo.id}`, { waitUntil: 'load' });
    const cobro = pag.locator('[data-registrar-cobro]');
    await cobro.waitFor({ timeout: 20000 });
    const href = await cobro.getAttribute('href');
    assert.ok(href.includes(`proyecto=${activo.id}`) && href.includes('tipo=ingreso') && href.includes(encodeURIComponent(`/proyectos/${activo.id}`)), `«Registrar cobro» abre el movimiento con el proyecto puesto: ${href}`);
    console.log(`    activo sin conceptos visible, planeando escondido, «Registrar cobro» → ${href}`);
  } finally {
    for (const p of [activo, planeando]) { try { await api(pag, `/orgs/${ORG}/proyectos/${p.id}/borrar`, { method: 'POST', body: { modo: 'borrar' } }); } catch { /* se queda en la demo; no estorba */ } }
  }
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

/* Mike, 21-nov-2026: «en la sección de proveedores, necesito que sea similar
 * a la de proyectos, donde cada proveedor tiene un proyecto y conceptos que se
 * le van a pagar y los pagos que se le van haciendo (…) los conceptos son
 * cuentas por pagar en vez de conceptos por cobrar». Un proveedor y una obra
 * propios: la cuenta por pagar se agrega desde la ficha, el pago a su nombre
 * la descuenta, y todo se borra al final. */
test('21-nov: el proveedor como el proyecto: saldo por pagar en su tarjeta, sus cuentas por pagar y sus pagos por obra', async () => {
  const { ctx, pag, errores } = await pestana({ width: 1280, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  let cliente = filas(await api(pag, `/orgs/${ORG}/clientes`)).find((c) => c.nombre === CLIENTE_PRUEBAS);
  if (!cliente) cliente = await api(pag, `/orgs/${ORG}/clientes`, { method: 'POST', body: { nombre: CLIENTE_PRUEBAS } });
  const sufijo = Date.now().toString(36).slice(-5);
  const obra = await api(pag, `/orgs/${ORG}/proyectos`, { method: 'POST', body: { nombre: `Obra proveedor ${sufijo}`, cliente_id: cliente.id, estado: 'activo' } });
  const prov = await api(pag, `/orgs/${ORG}/proveedores`, { method: 'POST', body: { nombre: `Proveedor navegador ${sufijo}`, tipo: 'materiales' } });
  const { cuenta } = await cuentaDePruebas(pag);
  let pago = null;
  try {
    await pag.goto(`${URL}/proveedores/${prov.id}`, { waitUntil: 'load' });
    await pag.locator('[data-saldo-por-pagar]').waitFor({ timeout: 20000 });
    assert.equal(await pag.locator('[data-seccion="editar-proveedor"]').count(), 0, 'los datos del proveedor se editan sólo al pedirlo');

    // La cuenta por pagar se agrega desde la ficha, escogiendo la obra.
    await pag.locator('[data-agregar-cuenta]').click();
    const forma = pag.locator('[data-forma-cuenta]').first();
    await forma.locator('[aria-label=Proyecto]').selectOption(obra.id);
    await forma.locator('[aria-label=Concepto]').fill('Tableros de prueba');
    await forma.locator('[aria-label=Monto]').fill('10,000');
    await forma.getByRole('button', { name: 'Agregar cuenta por pagar' }).click();
    const bloque = pag.locator(`[data-proyecto-del-proveedor="${obra.id}"]`);
    await bloque.waitFor({ timeout: 20000 });
    assert.match(await bloque.innerText(), /Tableros de prueba[\s\S]*\$10,000/, 'la cuenta por pagar sale dentro de su obra');
    assert.match(await pag.locator('[data-saldo-por-pagar]').innerText(), /\$10,000/, 'y el saldo por pagar del proveedor es lo acordado');

    // «Registrar pago» abre el movimiento con proveedor, obra y regreso.
    const href = await bloque.locator('[data-registrar-pago-proyecto]').getAttribute('href');
    assert.ok(href.includes('tipo=egreso') && href.includes(`contraparte=${prov.id}`) && href.includes(`proyecto=${obra.id}`) && href.includes(encodeURIComponent(`/proveedores/${prov.id}`)), `«Registrar pago» lleva proveedor, obra y regreso: ${href}`);

    // Un pago a su nombre en esa obra descuenta el saldo y sale en «Pagos».
    pago = await api(pag, `/orgs/${ORG}/movimientos`, { method: 'POST', body: { tipo: 'egreso', monto: 400000, fecha: new Date().toISOString().slice(0, 10), cuenta_id: cuenta.id, proyecto_id: obra.id, contraparte_tipo: 'proveedor', contraparte_id: prov.id, contraparte_nombre: prov.nombre, descripcion: `Anticipo ${sufijo}` } });
    await pag.reload({ waitUntil: 'load' });
    await bloque.waitFor({ timeout: 20000 });
    assert.match(await pag.locator('[data-saldo-por-pagar]').innerText(), /\$6,000/, 'el saldo por pagar baja con el pago');
    assert.match(await bloque.innerText(), new RegExp(`Anticipo ${sufijo}[\\s\\S]*\\$4,000`), 'el pago sale en la obra');

    // 7-dic: su cuenta bancaria se agrega, se edita y se borra desde la ficha.
    // La CLABE va con espacios y la API la guarda sin ellos.
    const cuentas = pag.locator('[data-cuentas-bancarias]');
    await cuentas.locator('[data-agregar-cuenta-bancaria]').click();
    let fb = cuentas.locator('[data-forma-cuenta-bancaria]');
    await fb.locator('[aria-label=Alias]').fill('Principal');
    await fb.locator('[aria-label=CLABE]').fill('002 180 00000000001 2');
    await fb.locator('[aria-label=Banco]').fill('Banamex');
    await fb.locator('[aria-label=Beneficiario]').fill('Maderas del Sur SA');
    await fb.getByRole('button', { name: 'Guardar cuenta' }).click();
    const cb = cuentas.locator('[data-cuenta-bancaria]');
    await cb.first().waitFor({ timeout: 15000 });
    assert.match(await cb.first().innerText(), /Principal · Banamex[\s\S]*002 180 00000000001 2/, 'la cuenta sale con su CLABE legible');

    // 16-dic: «Copiar» copia beneficiario, banco y CLABE (en dígitos pelones).
    await pag.evaluate(() => { window.__copiado = ''; navigator.clipboard.writeText = (t) => { window.__copiado = t; return Promise.resolve(); }; });
    await cb.first().locator('[data-copiar-cuenta]').click();
    const copiado = await pag.evaluate(() => window.__copiado);
    assert.equal(copiado, 'Beneficiario: Maderas del Sur SA\nBanco: Banamex\nCLABE: 002180000000000012', `Copiar copia los tres datos: ${JSON.stringify(copiado)}`);
    await cb.first().getByText('Copiada').waitFor({ timeout: 5000 });
    await cb.first().getByTitle('Editar esta cuenta').click();
    fb = cuentas.locator('[data-forma-cuenta-bancaria]');
    await fb.locator('[aria-label=Alias]').fill('Pagos de obra');
    await fb.getByRole('button', { name: 'Guardar cuenta' }).click();
    await cuentas.locator('[data-cuenta-bancaria]', { hasText: 'Pagos de obra' }).waitFor({ timeout: 15000 });
    await cb.first().getByTitle('Borrar esta cuenta').click();
    await cb.first().locator('[data-confirmar-borrar-cuenta]').click();
    await cb.first().waitFor({ state: 'detached', timeout: 15000 });
    assert.match(await cuentas.innerText(), /Sin cuentas bancarias todavía/, 'y se borra');

    // En la lista (renglones, 7-dic), su renglón enseña el saldo por pagar.
    await pag.goto(`${URL}/proveedores`, { waitUntil: 'load' });
    const saldo = pag.locator(`[data-saldo-proveedor="${prov.id}"]`);
    await saldo.waitFor({ timeout: 20000 });
    assert.match(await saldo.innerText(), /\$6,000/, 'su renglón trae el saldo por pagar');

    // Quitar la cuenta: el primer clic pregunta, el segundo borra.
    await pag.goto(`${URL}/proveedores/${prov.id}`, { waitUntil: 'load' });
    const renglon = bloque.locator('[data-cuenta-por-pagar]', { hasText: 'Tableros de prueba' });
    await renglon.waitFor({ timeout: 20000 });
    await renglon.getByTitle('Quitar esta cuenta por pagar').click();
    await renglon.locator('[data-confirmar-quitar]').click();
    await renglon.waitFor({ state: 'detached', timeout: 15000 });
    console.log(`    cuenta por pagar $10,000 − pago $4,000 = $6,000 por pagar; «Registrar pago» → ${href}`);
  } finally {
    if (pago) { try { await api(pag, `/orgs/${ORG}/movimientos/${pago.id}`, { method: 'DELETE' }); } catch { /* se queda en la demo */ } }
    try { await api(pag, `/orgs/${ORG}/proyectos/${obra.id}/borrar`, { method: 'POST', body: { modo: 'borrar' } }); } catch { /* se queda en la demo */ }
    try { await api(pag, `/orgs/${ORG}/proveedores/${prov.id}`, { method: 'DELETE' }); } catch { /* se queda en la demo */ }
  }
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

/* Mike, 19-nov-2026: «todas las obras cerradas (saldo 0 pendiente) hay que
 * ocultarlas ya, y necesito poder imprimir en PDF el estado de cuenta del
 * cliente (…) en la portada el saldo de cada proyecto y el total y después el
 * desglose de cada proyecto y sus pagos. Cada proyecto empieza en hoja nueva.
 * (…) También poder imprimir el estado de cuenta de proyecto por proyecto.»
 * Un cliente propio con una obra abierta y una pagada completa. */
test('19-nov: el estado de cuenta para mandar (cliente y proyecto) y las obras cerradas fuera', async () => {
  const { ctx, pag, errores } = await pestana({ width: 1280, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  const sello = Date.now().toString(36).slice(-5);
  const cliente = await api(pag, `/orgs/${ORG}/clientes`, { method: 'POST', body: { nombre: `Cliente del PDF ${sello}` } });
  const { cuenta } = await cuentaDePruebas(pag);
  const obra = async (nombre, precio, pagado) => {
    const p = await api(pag, `/orgs/${ORG}/proyectos`, { method: 'POST', body: { nombre, cliente_id: cliente.id, estado: 'activo' } });
    await api(pag, `/orgs/${ORG}/conceptos`, { method: 'POST', body: { proyecto_id: p.id, nombre: 'Cocina', descripcion: 'Cocina integral', cantidad: 1, precio_unitario: precio } });
    await api(pag, `/orgs/${ORG}/movimientos`, { method: 'POST', body: {
      tipo: 'ingreso', monto: pagado, fecha: '2026-03-01', cuenta_id: cuenta.id, proyecto_id: p.id,
      contraparte_tipo: 'cliente', contraparte_id: cliente.id, descripcion: 'Anticipo',
    } });
    return p;
  };
  const abierta = await obra(`Abierta ${sello}`, 30_000_00, 10_000_00);
  const pagada = await obra(`Pagada ${sello}`, 5_000_00, 5_000_00);
  try {
    // La lista de proyectos ya no enseña la pagada (saldo cero).
    await pag.goto(`${URL}/proyectos`, { waitUntil: 'load' });
    await pag.getByRole('heading', { name: 'Proyectos' }).waitFor({ timeout: 20000 });
    await pag.getByText(abierta.nombre).waitFor({ timeout: 20000 });
    assert.equal(await pag.getByText(pagada.nombre).count(), 0, 'la obra pagada completa no sale en la lista');

    // El de un proyecto: su portada y su hoja.
    await pag.goto(`${URL}/imprimir/proyecto/${abierta.id}`, { waitUntil: 'load' });
    await pag.locator('[data-doc-proyecto]').waitFor({ timeout: 30000 });
    assert.match(await pag.locator('[data-doc-portada] h1').innerText(), new RegExp(abierta.nombre), 'la portada dice el proyecto');
    assert.match(await pag.locator('[data-doc-portada]').innerText(), /\$20,000/, 'y su saldo: 30,000 − 10,000');
    assert.equal(await pag.locator('[data-doc-proyecto]').count(), 1, 'una hoja');

    // El del cliente: portada con su obra abierta y una hoja por proyecto; la pagada, sólo si se pide.
    await pag.goto(`${URL}/imprimir/cliente/${cliente.id}`, { waitUntil: 'load' });
    await pag.locator('[data-doc-portada]').waitFor({ timeout: 30000 })
      .catch(async () => assert.fail(`la portada del cliente no salió; la pantalla dice: ${(await texto(pag)).replace(/\s+/g, ' ').slice(0, 300)}`));
    await pag.locator('[data-doc-proyecto]').first().waitFor({ timeout: 30000 });
    assert.equal(await pag.locator('[data-doc-proyecto]').count(), 1, 'sólo la obra abierta');
    assert.equal(await pag.locator(`[data-doc-renglon="${abierta.nombre}"]`).count(), 1, 'la portada trae su saldo');
    assert.ok(await pag.locator('[data-doc-total]').count() === 1, 'y el total');
    await pag.locator('[data-incluir-cerradas]').check();
    await pag.waitForFunction(() => document.querySelectorAll('[data-doc-proyecto]').length === 2, null, { timeout: 30000 });
    console.log(`    «${cliente.nombre}»: portada, una hoja por obra abierta, la pagada sólo al pedirla`);
  } finally {
    try { await api(pag, `/orgs/${ORG}/clientes/${cliente.id}/borrar`, { method: 'POST', body: { modo: 'borrar' } }); } catch { /* se queda en la demo */ }
  }
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

/* Mike, 4-oct-2026: «en caso de querer generar un nuevo cliente con el email
 * de otro que ya existe, avisar que ya existe un cliente, presentar su info y
 * preguntar si es ese cliente el que estás buscando y ya usarlo». Aquí, con
 * la pantalla enfrente: se intenta dar de alta otro cliente con el correo de
 * uno que ya está, sale el aviso con su nombre, y «Sí, usar» lo escoge. */
test('un cliente nuevo con el correo de otro que ya existe: avisa, enseña quién es, y «Sí, usar» lo escoge', async () => {
  const { ctx, pag, errores } = await pestana({ width: 1280, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  // Un cliente con correo, por la API, para que haya con quién chocar.
  const correo = `dueno-${Date.now().toString(36)}@ejemplo.mx`;
  const dueno = await api(pag, `/orgs/${ORG}/clientes`, { method: 'POST', body: { nombre: 'Dueño del correo', correo, telefono: '5512345678' } });

  await pag.goto(`${URL}/proyectos/nuevo`, { waitUntil: 'load' });
  // 19-nov-2026: primero pregunta si es nuevo o ya existe.
  await pag.locator('[data-es-nuevo-o-existe]').waitFor({ timeout: 20000 });
  await pag.getByRole('button', { name: /Es un proyecto nuevo/ }).click();
  await pag.getByLabel('Cliente').waitFor({ timeout: 20000 });
  await pag.waitForTimeout(1000);
  await pag.getByLabel('Cliente').selectOption('__nuevo__');
  await pag.getByPlaceholder('Nombre o razón social').fill('Otro nombre cualquiera');
  await pag.getByPlaceholder('Correo (opcional)').fill(correo.toUpperCase());
  await pag.getByRole('button', { name: 'Guardar cliente' }).click();

  const aviso = pag.locator('[data-con-ese-correo]');
  await aviso.waitFor({ timeout: 15000 });
  assert.match(await aviso.innerText(), /Ya hay un cliente con el correo/, 'avisa que el correo ya es de alguien');
  assert.match(await aviso.innerText(), /Dueño del correo/, 'y dice quién es');
  assert.match(await aviso.innerText(), /5512345678/, 'con su teléfono');
  await pag.getByRole('button', { name: /Sí, usar Dueño del correo/ }).click();
  await pag.waitForTimeout(1500);
  assert.equal(await pag.getByLabel('Cliente').inputValue(), dueno.id, 'quedó escogido el que ya existía, sin crear otro');

  const lista = await api(pag, `/orgs/${ORG}/clientes`);
  assert.equal(lista.filas.filter((f) => f.correo === correo).length, 1, 'y sigue habiendo uno solo con ese correo');
  try { await api(pag, `/orgs/${ORG}/clientes/${dueno.id}/borrar`, { method: 'POST', body: { modo: 'borrar' } }); } catch { /* se queda en la demo; no estorba */ }
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

/* ═══════════════ 6 bis · editar la lista de ítems EN LA PANTALLA ═══════════════
 *
 * Mike lo reportó dos veces, y la segunda con la pantalla enfrente:
 *
 *   «en la lista de "productos del cliente" […] me sigue solo sumando las
 *   listas de ítems cuando quiero editar y borrar. Le doy guardar cambios y
 *   vuelve a sumar lo que estaba editable. No quita nada.»
 *
 * La primera vez se arregló el módulo y se probó el módulo
 * (`pruebas/items-proyecto.spec.ts`), que es lo que llamaba la pantalla. Lo
 * que NO se probó fue la pantalla: abrirla, teclear, borrar un renglón, picar
 * «Guardar cambios» y volver a mirar. Esta prueba hace exactamente eso, con
 * un navegador de verdad contra staging, porque es el único lugar donde se
 * ve lo que Mike ve.
 */

test('18-nov: el proyecto sólo lleva sus conceptos: sin lista de ítems ni obra de quell101, y guardar el proyecto no toca los ítems', async () => {
  const { ctx, pag, errores } = await pestana({ width: 1280, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });

  // Un proyecto propio de esta prueba, con su cliente, para no tocar nada de
  // los demás recorridos.
  let cliente = filas(await api(pag, `/orgs/${ORG}/clientes`))
    .find((c) => c.nombre === CLIENTE_PRUEBAS);
  if (!cliente) {
    cliente = await api(pag, `/orgs/${ORG}/clientes`, {
      method: 'POST', body: { nombre: CLIENTE_PRUEBAS },
    });
  }
  const proyecto = await api(pag, `/orgs/${ORG}/proyectos`, {
    method: 'POST',
    body: { nombre: `Ítems ${Date.now().toString(36).slice(-5)}`, cliente_id: cliente.id, estado: 'activo' },
  });
  for (const [nombre, monto] of [['Cocina', 100_00], ['Clóset', 200_00], ['Isla', 50_00]]) {
    await api(pag, `/orgs/${ORG}/items`, {
      method: 'POST',
      body: { nombre, monto, cantidad: 1, estado: 'vendido', proyecto_id: proyecto.id, cliente_id: cliente.id },
    });
  }

  await pag.goto(`${URL}/proyectos/${proyecto.id}`, { waitUntil: 'load' });
  await pag.locator('[data-conceptos]').waitFor({ timeout: 20000 });

  /* Mike, 18-nov-2026: «quita la sección de los elementos de obra que lee de
   * quell. Ya no vamos a importar de quell en tiempo real (…) Sólo existirán
   * los conceptos». El proyecto TIENE tres ítems en la API y la pantalla no
   * enseña ninguno, ni el bloque de la obra. */
  assert.equal(await pag.getByText('Ítems del proyecto').count(), 0, 'ya no hay lista de ítems');
  assert.equal(await pag.locator('[data-lista-items]').count(), 0);
  assert.equal(await pag.getByText('Obra en quell101').count(), 0, 'ni el bloque de la obra');
  assert.equal(await pag.getByRole('button', { name: /Editar la lista/ }).count(), 0, 'ni el botón para editar la lista');

  /* Mike, 6-oct (con botones): el plan de pagos del proyecto. Se agrega una
   * parcialidad de $300 sobre un proyecto de $350: queda pendiente, el
   * resumen dice que $50 siguen sin fecha, y el flujo la cuenta. Es el
   * proyecto propio de esta prueba, así que escribir aquí no toca la demo.
   *
   * 0.105.0 · el precio ya no lo suman los ítems: son los conceptos de cobro
   * (Mike, 18-nov-2026). Se le carga el mismo $350 como concepto y se vuelve
   * a abrir, para que el plan tenga contra qué medirse. */
  await api(pag, `/orgs/${ORG}/conceptos`, {
    method: 'POST',
    body: { proyecto_id: proyecto.id, descripcion: 'Precio del proyecto', cantidad: 1, precio_unitario: 350_00 },
  });
  await pag.reload({ waitUntil: 'load' });
  await pag.locator('[data-plan-pagos]').waitFor({ timeout: 20000 });
  assert.equal(await pag.locator('[data-parcialidad]').count(), 0, 'nace sin plan');
  await pag.locator('[data-plan-agregar]').click();
  await pag.locator('[data-plan-fecha]').fill('2026-11-20');
  await pag.locator('[data-plan-concepto]').fill('Entrega');
  await pag.locator('[data-plan-monto]').fill('300');
  await pag.locator('[data-plan-guardar]').click();
  await pag.locator('[data-parcialidad]').waitFor({ timeout: 10000 });
  assert.equal(await pag.locator('[data-parcialidad]').count(), 1);
  assert.equal(await pag.locator('[data-parcialidad-estado]').innerText(), 'pendiente', 'nada cobrado: pendiente entera');
  const resumen = await pag.locator('[data-plan-resumen]').innerText();
  assert.match(resumen, /Planeado \$300 de \$350/, `el resumen suma: ${resumen}`);
  assert.match(resumen, /\$50 por cobrar sin fecha/, 'y dice lo que falta fechar');
  const guardada = filas(await api(pag, `/orgs/${ORG}/plan_pagos?proyecto_id=${proyecto.id}`));
  assert.equal(guardada.length, 1);
  assert.equal(guardada[0].monto, 300_00, 'en centavos en la API');
  assert.equal(guardada[0].fecha, '2026-11-20');

  /* Guardar el proyecto ya no manda los ítems, así que no los puede tocar:
   * se cambia el nombre, se guarda, y los tres siguen ahí, vendidos. */
  await pag.getByRole('button', { name: /Editar el proyecto/ }).first().click();
  await pag.locator('form input[required]').first().fill(`${proyecto.nombre} bis`);
  await pag.getByRole('button', { name: /Guardar cambios/ }).click();
  await pag.getByText('Cambios guardados').waitFor({ timeout: 30000 });
  const quedaron = filas(await api(pag, `/orgs/${ORG}/items?proyecto_id=${proyecto.id}`))
    .filter((i) => i.estado === 'vendido')
    .map((i) => i.nombre)
    .sort();
  assert.deepEqual(quedaron, ['Clóset', 'Cocina', 'Isla'], 'guardar el proyecto no toca sus ítems');

  const p = await api(pag, `/orgs/${ORG}/proyectos/${proyecto.id}`);
  assert.equal(p.nombre, `${proyecto.nombre} bis`, 'el nombre sí se guardó');
  // El precio es el concepto de $350, no los $350 de los ítems: son dos
  // cifras iguales a propósito y la que manda es el concepto.
  assert.equal(p.precio_venta, 350_00, 'el precio es el concepto');
  assert.equal(p.n_conceptos, 1);

  console.log(`    ítems intactos: ${quedaron.join(', ')} · precio ${pesos2(p.precio_venta)} de 1 concepto`);
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('18-nov: la hoja del presupuesto: se escribe, se pega un rango de Sheets, se guarda y el total es el precio; y se guarda como plantilla', async () => {
  const { ctx, pag, errores } = await pestana({ width: 1280, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  let cliente = filas(await api(pag, `/orgs/${ORG}/clientes`)).find((c) => c.nombre === CLIENTE_PRUEBAS);
  if (!cliente) cliente = await api(pag, `/orgs/${ORG}/clientes`, { method: 'POST', body: { nombre: CLIENTE_PRUEBAS } });
  const proyecto = await api(pag, `/orgs/${ORG}/proyectos`, {
    method: 'POST',
    body: { nombre: `Hoja ${Date.now().toString(36).slice(-5)}`, cliente_id: cliente.id, estado: 'activo' },
  });

  /* Mike, 18-nov-2026, con botones: «Hoja dentro de dash». Una cuadrícula
   * como Sheets: se escribe, Enter baja, se pega un rango copiado de Sheets o
   * Excel, y el total de abajo es el precio del proyecto. */
  await pag.goto(`${URL}/proyectos/${proyecto.id}`, { waitUntil: 'load' });
  const hoja = pag.locator('[data-hoja]');
  await hoja.waitFor({ timeout: 20000 });
  const celda = (fila, col) => hoja.locator(`[data-fila="${fila}"][data-col="${col}"]`);

  // 0.108.0 · el producto y la descripción, cada uno en su columna.
  await celda(0, 'nombre').fill('CAR-01');
  await celda(0, 'descripcion').fill('Cocina integral');
  await celda(0, 'cantidad').fill('2');
  await celda(0, 'precio').fill('1500');
  assert.match(await hoja.locator('[data-hoja-importe]').first().innerText(), /\$3,000\b/, 'el importe se multiplica en el momento');
  // Enter baja a la misma columna del renglón de abajo, que ya está esperando.
  await celda(0, 'precio').press('Enter');
  assert.equal(await pag.evaluate(() => document.activeElement?.getAttribute('data-fila')), '1', 'Enter baja un renglón');

  /* Lo que llega al copiar tres renglones de Sheets: tabuladores, comas de
   * miles, signo de pesos, una columna de importe que se ignora y el salto
   * del final. Se pega en la primera celda (el producto) del renglón 2. */
  await celda(1, 'nombre').evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', 'Puertas\tDe intercomunicación\t6\t$7,500.00\t$45,000.00\r\nCubierta\tDe cuarzo (m²)\t3.5\t9,000\t31500\r\nDescuento\t\t1\t-1,500\t\r\n');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await hoja.locator('[data-hoja-fila="3"]').waitFor({ timeout: 5000 });
  assert.equal(await celda(2, 'nombre').inputValue(), 'Cubierta', 'cada celda en su lugar');
  assert.equal(await celda(2, 'descripcion').inputValue(), 'De cuarzo (m²)', 'la descripción en la suya');
  // Mike, 18-nov: «quiero celdas que separen las columnas».
  const raya = await celda(0, 'descripcion').evaluate((el) => getComputedStyle(el.closest('td')).borderLeftWidth);
  assert.equal(raya, '1px', 'cada celda con su raya');
  assert.match(await hoja.locator('[data-hoja-total]').innerText(), /\$78,000\b/, '3,000 + 45,000 + 31,500 − 1,500');

  await hoja.locator('[data-hoja-guardar]').click();
  await pag.getByText(/Hoja guardada · 4 conceptos/).waitFor({ timeout: 20000 });
  const p = await api(pag, `/orgs/${ORG}/proyectos/${proyecto.id}`);
  assert.equal(p.precio_venta, 78_000_00, 'el total de la hoja es el precio del proyecto');
  assert.equal(p.n_conceptos, 4);
  const guardados = filas(await api(pag, `/orgs/${ORG}/conceptos?proyecto_id=${proyecto.id}`)).sort((a, b) => a.orden - b.orden);
  assert.deepEqual(guardados.map((c) => [c.nombre, c.descripcion, c.cantidad, c.monto]), [
    ['CAR-01', 'Cocina integral', 2, 3_000_00], ['Puertas', 'De intercomunicación', 6, 45_000_00], ['Cubierta', 'De cuarzo (m²)', 3.5, 31_500_00], ['Descuento', '', 1, -1_500_00],
  ]);
  // Y la tarjeta del ingreso ya lo dice: el proyecto se vuelve a leer al guardar.
  await pag.locator('[data-precio-venta]', { hasText: '$78,000' }).waitFor({ timeout: 15000 });

  // Quitar un renglón y guardar: se quita de la base y el precio baja.
  await hoja.locator('[data-hoja-fila="3"] [data-hoja-quitar]').click();
  await hoja.locator('[data-hoja-guardar]').click();
  await pag.getByText(/Hoja guardada · 3 conceptos/).waitFor({ timeout: 20000 });
  assert.equal((await api(pag, `/orgs/${ORG}/proyectos/${proyecto.id}`)).precio_venta, 79_500_00, 'sin el descuento');

  /* 19-nov · Mike: «quiero poder acomodar el orden de los conceptos». La
   * Cubierta sube con su botón y luego con Alt+↑, y se guarda primera. */
  await hoja.locator('[data-hoja-subir="2"]').click();
  assert.equal(await celda(1, 'nombre').inputValue(), 'Cubierta', '↑ la sube un lugar');
  await celda(1, 'nombre').focus();
  await celda(1, 'nombre').press('Alt+ArrowUp');
  assert.equal(await celda(0, 'nombre').inputValue(), 'Cubierta', 'Alt+↑ la sube otro');
  assert.equal(await pag.evaluate(() => document.activeElement?.getAttribute('data-fila')), '0', 'el foco se va con el renglón');
  await hoja.locator('[data-hoja-cambios]').waitFor({ timeout: 5000 });
  await hoja.locator('[data-hoja-guardar]').click();
  // El aviso del guardado anterior puede seguir puesto: se espera a que la
  // hoja ya no tenga cambios sin guardar.
  await hoja.locator('[data-hoja-cambios]').waitFor({ state: 'detached', timeout: 20000 });
  const enOrden = filas(await api(pag, `/orgs/${ORG}/conceptos?proyecto_id=${proyecto.id}`)).sort((a, b) => a.orden - b.orden);
  assert.deepEqual(enOrden.map((c) => c.nombre), ['Cubierta', 'CAR-01', 'Puertas'], 'se guarda en el orden nuevo');

  // Guardarla como plantilla, y que la plantilla traiga sus renglones en centavos.
  const nombre = `Navegador ${Date.now().toString(36).slice(-5)}`;
  await hoja.locator('[data-plantillas]').click();
  await hoja.locator('[data-plantilla-nombre]').fill(nombre);
  await hoja.locator('[data-plantilla-guardar]').click();
  await pag.getByText(`Plantilla «${nombre}» guardada con 3 renglones`).waitFor({ timeout: 20000 });
  const pl = filas(await api(pag, `/orgs/${ORG}/plantillas_presupuesto`)).find((x) => x.nombre === nombre);
  assert.ok(pl, 'la plantilla quedó en la API');
  assert.deepEqual(pl.renglones.map((r) => r.precio_unitario), [9_000_00, 1_500_00, 7_500_00]);
  await api(pag, `/orgs/${ORG}/plantillas_presupuesto/${pl.id}`, { method: 'DELETE' });

  console.log(`    hoja: 4 renglones (uno escrito, tres pegados) = ${pesos2(p.precio_venta)}; plantilla de 3`);
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('el estado de cuenta del proyecto va sin IVA, y un pago se abre y se liga a su factura', async () => {
  /* Encargo de Mike del 21-sep: «necesito poder exportar un estado de cuenta
   * en pdf y un excel con lo siguiente de cada proyecto: saldo general,
   * lista de productos en proyecto, subtotal, IVA y total de proyecto
   * completo, movimientos de proyecto (pagos), fecha del día que se genera».
   *
   * Este papel se le manda a un cliente, así que lo que se mide es que los
   * números que se VEN cuadren: la suma de la lista contra el subtotal, y
   * el subtotal más el IVA contra el total. Un documento que no cuadra lo
   * descubre quien lo recibe. */
  const { ctx, pag, errores } = await pestana({ width: 1280, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });

  let cliente = filas(await api(pag, `/orgs/${ORG}/clientes`))
    .find((c) => c.nombre === CLIENTE_PRUEBAS);
  if (!cliente) {
    cliente = await api(pag, `/orgs/${ORG}/clientes`, { method: 'POST', body: { nombre: CLIENTE_PRUEBAS } });
  }
  const proyecto = await api(pag, `/orgs/${ORG}/proyectos`, {
    method: 'POST',
    body: { nombre: `Estado ${Date.now().toString(36).slice(-5)}`, cliente_id: cliente.id, estado: 'activo' },
  });
  await api(pag, `/orgs/${ORG}/items`, {
    method: 'POST',
    body: {
      cliente_id: cliente.id, proyecto_id: proyecto.id,
      nombre: 'Puerta del estado', monto: 30_000_00, cantidad: 2, estado: 'vendido', tipo: 'mueble',
    },
  });
  // 0.105.0 · el precio son los conceptos de cobro (Mike, 18-nov-2026).
  await api(pag, `/orgs/${ORG}/conceptos`, {
    method: 'POST',
    body: { proyecto_id: proyecto.id, descripcion: 'Puerta del estado', cantidad: 2, precio_unitario: 15_000_00 },
  });
  // En la cuenta de pruebas, no en la primera de la lista: desde que la
  // empresa demo es una sola (1-oct), la primera es «Banco Demo», la de la
  // siembra, y cada corrida le dejaba movimientos.
  const { cuenta } = await cuentaDePruebas(pag);
  await api(pag, `/orgs/${ORG}/movimientos`, {
    method: 'POST',
    body: {
      tipo: 'ingreso', monto: 10_000_00, fecha: '2026-03-01',
      cuenta_id: cuenta.id, proyecto_id: proyecto.id,
      contraparte_tipo: 'cliente', contraparte_id: cliente.id, descripcion: 'Anticipo del estado',
    },
  });
  /* 0.107.0 · Mike, 18-nov-2026: «NECESITO PODER LIGAR LOS PAGOS CARGADOS
   * NUEVOS CON LAS FACTURAS EXISTENTES». Un pago de $11,600 sin factura y una
   * factura que ya existe por $10,000 + $1,600 de IVA. */
  const pago = await api(pag, `/orgs/${ORG}/movimientos`, {
    method: 'POST',
    body: {
      tipo: 'ingreso', monto: 11_600_00, fecha: '2026-03-02',
      cuenta_id: cuenta.id, proyecto_id: proyecto.id,
      contraparte_tipo: 'cliente', contraparte_id: cliente.id, descripcion: 'Estimación del estado',
    },
  });
  const uuid = `NAVEGADOR-${Date.now().toString(36).toUpperCase()}`;
  const factura = await api(pag, `/orgs/${ORG}/fiscal/cfdi`, {
    method: 'POST',
    body: { uuid, tipo: 'ingreso', razon_social: CLIENTE_PRUEBAS, subtotal: 10_000_00, iva: 1_600_00, total: 11_600_00, fecha: '2026-03-02' },
  });

  // Se llega por donde llega Mike: el botón del proyecto, no la dirección.
  await pag.goto(`${URL}/proyectos/${proyecto.id}`, { waitUntil: 'load' });
  await pag.getByRole('link', { name: /Estado de cuenta/ }).first().click();
  await pag.getByRole('heading', { name: 'Estado de cuenta' }).waitFor({ timeout: 30000 });
  await pag.getByText('Lo que se cobra').first().waitFor({ timeout: 20000 });

  /* 0.107.0 · SIN IVA (Mike, 18-nov-2026): «En los estados de cuenta de
   * los proyectos, siempre haz las cuentas sin IVA y desglosa por aparte el
   * IVA». Con centavos: el papel se lo suma el cliente. Antes de ligar, el
   * pago de $11,600 no tiene factura y cuenta completo. */
  const dice = await texto(pag);
  assert.ok(dice.includes(pesos2(30_000_00)), `el precio sin IVA, con centavos: ${pesos2(30_000_00)}`);
  assert.ok(!dice.includes(pesos2(34_800_00)), 'ya no se le suma 16 % al precio');
  assert.ok(/Generado el/.test(dice), 'trae la fecha del día que se genera');
  assert.equal(await pag.locator('[data-pagado-sin-iva]').innerText(), pesos2(21_600_00), 'sin factura, el pago cuenta completo');

  // Picar el pago abre su panel: su dinero, sin factura, y la factura que existe para ligarla.
  await pag.locator(`[data-pago="${pago.id}"]`).click();
  const panel = pag.locator(`[data-panel-pago="${pago.id}"]`);
  await panel.waitFor({ timeout: 15000 });
  await panel.locator('[data-sin-factura]').waitFor({ timeout: 15000 });
  assert.equal(await panel.locator('[data-abrir-movimiento]').getAttribute('href'), `/movimientos/${pago.id}/editar`, 'y lleva al movimiento');
  const ligar = panel.locator(`[data-ligar-factura="${factura.id}"]`);
  await ligar.waitFor({ timeout: 15000 });
  assert.match(await ligar.innerText(), /Ligar \$11,600\.00/, 'propone aplicarle todo el pago');
  await ligar.click();
  await panel.locator(`[data-factura-ligada="${factura.id}"]`).waitFor({ timeout: 15000 });
  assert.equal(await panel.locator('[data-pago-cifra="iva"]').innerText(), pesos2(1_600_00), 'el pago se lleva el IVA de su factura');
  await pag.keyboard.press('Escape');
  assert.equal(await pag.locator('[data-panel-pago]').count(), 0, 'Escape cierra el panel');

  // El papel ya lo dice: la factura en su renglón, $10,000 sin IVA y el IVA aparte.
  await pag.locator(`[data-pago="${pago.id}"] [data-pago-factura]`, { hasText: uuid.slice(0, 8) }).waitFor({ timeout: 15000 });
  assert.equal(await pag.locator('[data-pagado-sin-iva]').innerText(), pesos2(20_000_00), '10,000 + 10,000, sin IVA');
  assert.equal(await pag.locator('[data-iva-cobrado]').innerText(), pesos2(1_600_00), 'el IVA cobrado, aparte');
  assert.equal(await pag.locator('[data-saldo]').innerText(), pesos2(10_000_00), 'saldo: 30,000 − 20,000');

  /* Las dos salidas que pidió.
   *
   * El PDF lo hace el navegador —abrir el diálogo de imprimir del sistema no
   * se puede medir desde aquí—, así que de ése se comprueba que el botón
   * esté.
   *
   * El Excel es una LIGA y no un botón: el archivo lo arma la API y el
   * navegador lo baja solo. Eso importa para la prueba y no es un detalle:
   * un `<a href>` tiene rol de liga, y buscarlo como botón lo deja sin
   * encontrar. Así se cayó el despliegue #56, con la descarga esperando un
   * clic que nunca ocurrió. */
  // 19-nov-2026: el PDF es el documento formal, en su propia página.
  const pdf = pag.getByRole('link', { name: /PDF para mandar/ });
  await pdf.waitFor({ timeout: 10000 });
  assert.match(await pdf.getAttribute('href'), /^\/imprimir\/proyecto\//, 'el PDF lleva al documento formal');
  const liga = pag.getByRole('link', { name: /Bajar Excel/ });
  await liga.waitFor({ timeout: 10000 });
  assert.ok(/\/estado\.xlsx$/.test(await liga.getAttribute('href')), 'la liga apunta a la ruta de la API');
  const bajada = pag.waitForEvent('download', { timeout: 30000 });
  await liga.click();
  const archivo = await bajada;
  assert.ok(/\.xlsx$/.test(archivo.suggestedFilename()), `el Excel se baja: ${archivo.suggestedFilename()}`);
  /* Y que traiga algo: un ZIP vacío también se «baja». */
  const { size } = await stat(await archivo.path());
  assert.ok(size > 500, `y el archivo trae contenido: ${size} bytes`);

  // Que la factura de prueba no se quede viva en la demo: fuera la liga y cancelada.
  await api(pag, `/orgs/${ORG}/fiscal/cfdi/${factura.id}/desligar`, { method: 'POST', body: { movimiento_id: pago.id } });
  await api(pag, `/orgs/${ORG}/fiscal/cfdi/${factura.id}/cancelar`, { method: 'POST' });

  console.log(`    precio ${pesos2(30_000_00)} sin IVA, pagado ${pesos2(20_000_00)}, IVA ${pesos2(1_600_00)} aparte; factura ligada desde el estado de cuenta`);
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

/* ═══════════════ bill101 dentro de «Fiscal» (19-nov-2026) ═══════════════
 *
 * Mike: «vamos a fusionar bill101 con dash101. bill101 va a entrar en el menú
 * "Fiscal" de dash101». Aquí se mide que sus secciones abren con datos de la
 * API, que una factura se ve, se abre y se marca cancelada, y que la factura
 * nueva encuentra la clave del SAT en su catálogo.
 *
 * NO se timbra, no se toca Facturama, la FIEL ni el SAT: de esas pantallas
 * sólo se mide que abren. */

test('8-dic: un pago por el subtotal de su factura se pregunta antes de ligarlo, y «con IVA» corrige el monto', async () => {
  /* Mike, 8-dic-2026: «uno era de 75k más IVA y lo tomó como 75k ya con IVA
   * incluido». Un cobro capturado por $75,000 y su factura de $75,000 + IVA:
   * al ligarlo desde el estado de cuenta sale la pregunta, y «Fue de
   * $87,000.00 con IVA» deja el cobro en $87,000 con $12,000 de IVA. */
  const { ctx, pag, errores } = await pestana({ width: 1280, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  let cliente = filas(await api(pag, `/orgs/${ORG}/clientes`)).find((c) => c.nombre === CLIENTE_PRUEBAS);
  if (!cliente) cliente = await api(pag, `/orgs/${ORG}/clientes`, { method: 'POST', body: { nombre: CLIENTE_PRUEBAS } });
  const sello = Date.now().toString(36).slice(-5);
  const proyecto = await api(pag, `/orgs/${ORG}/proyectos`, { method: 'POST', body: { nombre: `Subtotal ${sello}`, cliente_id: cliente.id, estado: 'activo' } });
  const { cuenta } = await cuentaDePruebas(pag);
  const pago = await api(pag, `/orgs/${ORG}/movimientos`, { method: 'POST', body: { tipo: 'ingreso', monto: 75_000_00, fecha: '2026-12-07', cuenta_id: cuenta.id, proyecto_id: proyecto.id, contraparte_tipo: 'cliente', contraparte_id: cliente.id, descripcion: `Cobro ${sello}` } });
  const factura = await api(pag, `/orgs/${ORG}/fiscal/cfdi`, { method: 'POST', body: { uuid: `SUBTOTAL-${sello.toUpperCase()}-${Date.now()}`, tipo: 'ingreso', razon_social: CLIENTE_PRUEBAS, subtotal: 75_000_00, iva: 12_000_00, total: 87_000_00, fecha: '2026-11-27' } });
  try {
    await pag.goto(`${URL}/proyectos/${proyecto.id}/estado-de-cuenta`, { waitUntil: 'load' });
    await pag.locator(`[data-pago="${pago.id}"]`).click();
    const panel = pag.locator(`[data-panel-pago="${pago.id}"]`);
    await panel.locator(`[data-ligar-factura="${factura.id}"]`).click();
    const pregunta = pag.locator('[data-pregunta-subtotal]');
    await pregunta.waitFor({ timeout: 15000 });
    assert.match(await pregunta.innerText(), /\$75,000\.00[\s\S]*\$75,000\.00 \+ IVA \$12,000\.00 = \$87,000\.00/, 'dice el pago y la factura, con IVA');
    assert.equal((await api(pag, `/orgs/${ORG}/movimientos/${pago.id}`)).facturado, false, 'mientras pregunta, no se ligó nada');
    await pregunta.locator('[data-subtotal-con-iva]').click();
    await panel.locator(`[data-factura-ligada="${factura.id}"]`).waitFor({ timeout: 15000 });
    const m = await api(pag, `/orgs/${ORG}/movimientos/${pago.id}`);
    assert.equal(m.monto, 87_000_00, 'el cobro quedó en $87,000');
    assert.equal(m.iva, 12_000_00, 'con los $12,000 de IVA de su factura');
    assert.equal(await panel.locator('[data-pago-cifra="iva"]').innerText(), pesos2(12_000_00), 'y el panel lo dice');
    console.log(`    $75,000 contra $75,000 + IVA: pregunta, y «con IVA» lo deja en ${pesos2(m.monto)} con ${pesos2(m.iva)} de IVA`);
  } finally {
    try { await api(pag, `/orgs/${ORG}/fiscal/cfdi/${factura.id}/desligar`, { method: 'POST', body: { movimiento_id: pago.id } }); } catch { /* se queda en la demo */ }
    try { await api(pag, `/orgs/${ORG}/movimientos/${pago.id}`, { method: 'DELETE' }); } catch { /* se queda en la demo */ }
    try { await api(pag, `/orgs/${ORG}/proyectos/${proyecto.id}/borrar`, { method: 'POST', body: { modo: 'borrar' } }); } catch { /* se queda en la demo */ }
  }
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('8-dic: el monto de un pago con una factura se corrige desde el formulario, hasta el total de la factura', async () => {
  /* Mike, 8-dic-2026: «No me deja editar este movimiento. Hoy está como
   * 30,000 y en realidad deben ser $34,800 como en la factura (…) Me pide que
   * lo desligue, pero no aparece ligado a ninguna factura». */
  const { ctx, pag, errores } = await pestana({ width: 1280, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  const sello = Date.now().toString(36).slice(-5);
  const { cuenta } = await cuentaDePruebas(pag);
  let cliente = filas(await api(pag, `/orgs/${ORG}/clientes`)).find((c) => c.nombre === CLIENTE_PRUEBAS);
  if (!cliente) cliente = await api(pag, `/orgs/${ORG}/clientes`, { method: 'POST', body: { nombre: CLIENTE_PRUEBAS } });
  const pago = await api(pag, `/orgs/${ORG}/movimientos`, { method: 'POST', body: { tipo: 'ingreso', monto: 30_000_00, fecha: '2026-11-28', cuenta_id: cuenta.id, contraparte_tipo: 'cliente', contraparte_id: cliente.id, descripcion: `HOLCIM ${sello}` } });
  const factura = await api(pag, `/orgs/${ORG}/fiscal/cfdi`, { method: 'POST', body: { uuid: `HOLCIM-${sello.toUpperCase()}-${Date.now()}`, tipo: 'ingreso', razon_social: CLIENTE_PRUEBAS, subtotal: 30_000_00, iva: 4_800_00, total: 34_800_00, fecha: '2026-11-27' } });
  await api(pag, `/orgs/${ORG}/fiscal/cfdi/${factura.id}/ligar`, { method: 'POST', body: { movimiento_id: pago.id, si_es_el_subtotal: 'abono' } });
  try {
    await pag.goto(`${URL}/movimientos/${pago.id}/editar`, { waitUntil: 'load' });
    await pag.locator('[data-factura-del-pago]').waitFor({ timeout: 25000 });
    assert.match(await pag.locator('[data-factura-del-pago]').innerText(), /\$34,800/, 'dice a qué factura está ligado y de cuánto es');
    assert.equal(await pag.locator('[data-monto-fijo]').count(), 0, 'y ya no pide desligar algo que no se ve');
    await pag.locator('input[type="number"]').first().fill('34800');
    await pag.getByRole('button', { name: /^Guardar cambios$/ }).click();
    await pag.waitForURL(/\/movimientos(\?|$)/, { timeout: 30000 });
    const m = await api(pag, `/orgs/${ORG}/movimientos/${pago.id}`);
    assert.equal(m.monto, 34_800_00, 'quedó en $34,800');
    assert.equal(m.iva, 4_800_00, 'con el IVA completo de su factura');
    assert.equal(m.subtotal, 30_000_00, 'y $30,000 sin IVA');
    console.log(`    HOLCIM: $30,000 → ${pesos2(m.monto)} desde el formulario, IVA ${pesos2(m.iva)}`);
  } finally {
    try { await api(pag, `/orgs/${ORG}/fiscal/cfdi/${factura.id}/desligar`, { method: 'POST', body: { movimiento_id: pago.id } }); } catch { /* se queda en la demo */ }
    try { await api(pag, `/orgs/${ORG}/movimientos/${pago.id}`, { method: 'DELETE' }); } catch { /* se queda en la demo */ }
  }
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('11-dic: el estado de cuenta se manda con liga, la liga queda congelada, y abajo del proyecto está su bitácora', async () => {
  /* Mike, 11-dic-2026: «quiero poder tener la opción de enviar estado de
   * cuenta con link (…) de ese momento en esa fecha. Y que ese link tenga
   * todos los rastreos posibles», y «en dash hay una lista de todos los links
   * enviados de estado de cuenta abajo del proyecto y cuando doy click sobre
   * uno (…) me abre la lista de log de ese link y ese pdf». */
  const { ctx, pag, errores } = await pestana({ width: 1280, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  let cliente = filas(await api(pag, `/orgs/${ORG}/clientes`)).find((c) => c.nombre === CLIENTE_PRUEBAS);
  if (!cliente) cliente = await api(pag, `/orgs/${ORG}/clientes`, { method: 'POST', body: { nombre: CLIENTE_PRUEBAS } });
  const sello = Date.now().toString(36).slice(-5);
  const obra = await api(pag, `/orgs/${ORG}/proyectos`, { method: 'POST', body: { nombre: `Liga ${sello}`, cliente_id: cliente.id, estado: 'activo' } });
  await api(pag, `/orgs/${ORG}/conceptos`, { method: 'POST', body: { proyecto_id: obra.id, descripcion: 'Muro de la liga', cantidad: 1, precio_unitario: 300_000_00 } });
  const { cuenta } = await cuentaDePruebas(pag);
  const pago = await api(pag, `/orgs/${ORG}/movimientos`, { method: 'POST', body: { tipo: 'ingreso', monto: 100_000_00, fecha: '2026-12-10', cuenta_id: cuenta.id, proyecto_id: obra.id } });
  let otroPago = null;
  try {
    // Desde el estado de cuenta: «Enviar con link», a quién, y la liga.
    await pag.goto(`${URL}/proyectos/${obra.id}/estado-de-cuenta`, { waitUntil: 'load' });
    await pag.locator('[data-enviar-con-liga]').first().click();
    const dialogo = pag.locator('[data-dialogo-liga]');
    await dialogo.getByLabel('A quién').fill(`Contador ${sello}`);
    await dialogo.getByRole('button', { name: 'Crear la liga' }).click();
    const liga = await dialogo.locator('[data-liga-creada]').inputValue();
    assert.match(liga, /\/v\/[A-Za-z0-9]{22}$/, `una liga corta con su token: ${liga}`);
    const ruta = new globalThis.URL(liga).pathname;

    // La abre alguien SIN sesión: ve el papel con los números de hoy.
    const ajeno = await nav.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
    const v = await ajeno.newPage();
    await v.goto(`${URL}${ruta}`, { waitUntil: 'load' });
    await v.locator('[data-liga-fecha]').waitFor({ timeout: 20000 });
    const papel = await v.evaluate(() => document.body.innerText);
    assert.ok(papel.includes(`Liga ${sello}`), 'el papel dice el proyecto');
    assert.ok(papel.includes(pesos2(200_000_00)), 'y su saldo sin IVA: 300,000 − 100,000');
    assert.match(papel, /Documento con seguimiento/, 'y avisa que tiene seguimiento');
    await v.waitForTimeout(2600); // 2 s a la vista: cuenta como vista
    await v.evaluate(() => window.dispatchEvent(new Event('beforeprint'))); // «Imprimir / Guardar PDF»
    await v.waitForTimeout(500);

    // Se mueve el proyecto: la liga sigue diciendo lo de ese día.
    otroPago = await api(pag, `/orgs/${ORG}/movimientos`, { method: 'POST', body: { tipo: 'ingreso', monto: 50_000_00, fecha: '2026-12-11', cuenta_id: cuenta.id, proyecto_id: obra.id } });
    await v.reload({ waitUntil: 'load' });
    await v.locator('[data-liga-fecha]').waitFor({ timeout: 20000 });
    assert.ok((await v.evaluate(() => document.body.innerText)).includes(pesos2(200_000_00)), 'congelada: sigue en $200,000 aunque ya entraron $50,000 más');
    await v.waitForTimeout(2600);
    await ajeno.close();

    // Otro dispositivo: una computadora.
    const otro = await nav.newContext({ viewport: { width: 1280, height: 900 } });
    const w = await otro.newPage();
    await w.goto(`${URL}${ruta}`, { waitUntil: 'load' });
    await w.locator('[data-liga-fecha]').waitFor({ timeout: 20000 });
    await w.waitForTimeout(2600);
    await otro.close();

    // Abajo del proyecto: la liga con su resumen, y al picarla su bitácora.
    await pag.goto(`${URL}/proyectos/${obra.id}`, { waitUntil: 'load' });
    const lista = pag.locator('[data-ligas-enviadas]');
    const renglon = lista.locator('[data-liga-enviada]', { hasText: `Contador ${sello}` });
    await renglon.waitFor({ timeout: 20000 });
    const resumen = await renglon.locator('[data-resumen-liga]').innerText();
    assert.match(resumen, /3 vistas · 2 dispositivos · 1 PDF/, `el resumen: ${resumen}`);
    await renglon.locator('button').first().click();
    const bitacora = renglon.locator('[data-bitacora]');
    await bitacora.waitFor({ timeout: 15000 });
    const log = await bitacora.innerText();
    assert.match(log, /Abrió la liga/, 'la bitácora dice cuándo la abrieron');
    assert.match(log, /Imprimió o guardó el PDF/, 'y cuándo imprimieron o guardaron el PDF');
    assert.match(log, /iPhone/, 'desde qué dispositivo');
    assert.match(log, /Dispositivo 2/, 'y distingue el segundo');

    // Revocada: la liga ya no abre, y lo dice con palabras.
    await renglon.getByRole('button', { name: 'Revocar' }).click();
    await renglon.locator('[data-confirmar-revocar]').click();
    await renglon.getByText('revocada').waitFor({ timeout: 15000 });
    const tarde = await nav.newContext();
    const t = await tarde.newPage();
    await t.goto(`${URL}${ruta}`, { waitUntil: 'load' });
    await t.locator('[data-liga-error]').waitFor({ timeout: 20000 });
    assert.match(await t.locator('[data-liga-error]').innerText(), /ya no está disponible/);
    await tarde.close();
    console.log(`    liga ${ruta}: congelada en ${pesos2(200_000_00)}, 3 vistas desde 2 dispositivos, 1 PDF, revocada`);
  } finally {
    for (const m of [pago, otroPago]) if (m) { try { await api(pag, `/orgs/${ORG}/movimientos/${m.id}`, { method: 'DELETE' }); } catch { /* se queda en la demo */ } }
    try { await api(pag, `/orgs/${ORG}/proyectos/${obra.id}/borrar`, { method: 'POST', body: { modo: 'borrar' } }); } catch { /* se queda en la demo */ }
  }
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});
test('19-nov: bill101 vive en «Fiscal»: sus secciones abren, una factura se ve y se marca cancelada, y la nueva encuentra la clave del SAT', async () => {
  const { ctx, pag, errores } = await pestana(undefined, true);
  pag.on('dialog', (d) => d.accept());
  const lista = (ms = 30000) => pag.locator('[data-lista="1"]').first().waitFor({ timeout: ms });

  // El inicio: las fichas de las secciones y lo que calcula la API.
  await pag.goto(`${URL}/fiscal`, { waitUntil: 'load' });
  await lista();
  const fichas = await pag.locator('[data-fichas-fiscal] a').allInnerTexts();
  assert.deepEqual(fichas.map((t) => t.trim()), ['Inicio', 'Facturas', 'Por ligar', 'Falta la factura', 'Impuestos', 'SAT', 'Ajustes'], 'las secciones de bill101, más «Falta la factura» de dash101');
  await pag.locator('#anual').waitFor({ timeout: 20000 });
  await pag.locator('#cuadre').waitFor({ timeout: 20000 });

  // Una factura recibida, capturada a mano por la API: sale en su mes.
  const uuid = `FISCAL-${Date.now().toString(36).toUpperCase()}`;
  const mes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit' }).format(new Date());
  const factura = await api(pag, `/orgs/${ORG}/fiscal/cfdi`, {
    method: 'POST',
    body: { uuid, tipo: 'egreso', razon_social: `Proveedor ${uuid}`, subtotal: 1_000_00, iva: 160_00, total: 1_160_00, fecha: `${mes}-01` },
  });
  await pag.goto(`${URL}/fiscal/facturas?lado=recibidas&mes=${mes}`, { waitUntil: 'load' });
  const renglon = pag.locator('#lista-facturas li', { hasText: `Proveedor ${uuid}` });
  await renglon.waitFor({ timeout: 30000 });
  assert.match(await renglon.innerText(), /\$1,160\.00/, 'con su total');
  assert.match(await renglon.innerText(), /A mano/, 'y dice que se capturó a mano');
  assert.match(await renglon.innerText(), /Sin ligar/, 'y que no está ligada');

  // Se abre: sus cifras, y como no se timbró aquí se puede marcar cancelada.
  await renglon.locator('a').click();
  await pag.waitForURL(new RegExp(`/fiscal/facturas/${factura.id}`), { timeout: 30000 });
  await pag.locator('#t-dinero').waitFor({ timeout: 30000 });
  assert.match(await texto(pag), /\$1,000\.00/, 'el subtotal');
  assert.equal(await pag.locator('#b-cancelar').count(), 0, 'una que no se timbró aquí no ofrece cancelar ante el SAT');
  await pag.locator('#b-marcar-cancelada').click();
  await pag.getByText('Esta factura está cancelada').waitFor({ timeout: 30000 });
  const despues = await api(pag, `/orgs/${ORG}/fiscal/cfdi/${factura.id}`);
  assert.equal(despues.estado, 'cancelada', 'quedó cancelada en la API');

  // Impuestos y el estado de cuenta fiscal: lo que dice la API, mes por mes.
  await pag.goto(`${URL}/fiscal/impuestos`, { waitUntil: 'load' });
  await pag.locator('#meses details').first().waitFor({ timeout: 30000 });
  assert.equal(await pag.locator('#meses details').count(), 12, 'los doce meses');
  await pag.locator('#anual').waitFor({ timeout: 10000 });
  await pag.getByRole('link', { name: 'Estado de cuenta fiscal' }).click();
  await pag.waitForURL(/\/fiscal\/estado/, { timeout: 30000 });
  await pag.getByText('Ingresos facturados').first().waitFor({ timeout: 30000 });

  // La factura nueva: la clave del SAT sale de su catálogo, escrita o por categorías.
  await pag.goto(`${URL}/fiscal/nueva`, { waitUntil: 'load' });
  await pag.locator('#f-nueva').waitFor({ timeout: 30000 });
  await pag.locator('[name=clave_prod_serv]').fill('mueble');
  await pag.locator('[data-sugerencias] [data-i]').first().waitFor({ timeout: 30000 });
  await pag.locator('[data-sugerencias] [data-i]').first().dispatchEvent('mousedown');
  assert.match(await pag.locator('[name=clave_prod_serv]').inputValue(), /^\d{8}$/, 'se escogió una clave de ocho dígitos');
  await pag.locator('[data-nombre-clave]').waitFor({ timeout: 20000 });
  await pag.locator('[data-categorias]').click();
  await pag.locator('[data-dialogo-categorias] [data-div]').first().waitFor({ timeout: 30000 });
  await pag.keyboard.press('Escape');
  await pag.locator('[data-dialogo-categorias]').waitFor({ state: 'detached', timeout: 10000 });
  assert.equal(await pag.locator('#b-timbrar').count(), 1, 'el botón de timbrar está (aquí no se oprime)');

  // Lo demás abre: prefacturas, lo intentado, el SAT y los ajustes.
  for (const [ruta, senal] of [['/fiscal/prefacturas', 'Prefacturas'], ['/fiscal/emisiones', 'Lo intentado'], ['/fiscal/ligar', 'Por ligar']]) {
    await pag.goto(`${URL}${ruta}`, { waitUntil: 'load' });
    await lista();
    await pag.getByRole('heading', { name: senal }).waitFor({ timeout: 20000 });
  }
  await pag.goto(`${URL}/fiscal/sat`, { waitUntil: 'load' });
  await pag.locator('#t-fiel').waitFor({ timeout: 30000 });
  await pag.goto(`${URL}/fiscal/ajustes`, { waitUntil: 'load' });
  await pag.locator('#f-empresa').waitFor({ timeout: 30000 });
  await pag.locator('#f-ejercicio').waitFor({ timeout: 10000 });
  await pag.locator('#t-pac').waitFor({ timeout: 10000 });

  // La dirección vieja de «Facturas» lleva a la nueva.
  await pag.goto(`${URL}/fiscal/cfdi`, { waitUntil: 'load' });
  await pag.waitForURL(/\/fiscal\/facturas/, { timeout: 30000 });

  console.log(`    Fiscal: ${fichas.length} secciones; la factura ${uuid} se vio, se abrió y se marcó cancelada`);
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('6-oct: el flujo proyectado se presenta por bloques —semana, quincena, mes, trimestre, semestre, año— y cada bloque abre lo que tiene planeado; la nómina se programa desde Nómina', async () => {
  /* Mike, 6-oct: «en la proyección de flujos necesito que haya opción para
   * presentar por bloques de tiempo (…) Quiero ver todos los gastos y los
   * cobros que están planeados para esa semana. Hay que ver en nómina el
   * programar la nómina para que también se considere en los gastos».
   *
   * SÓLO SE LEE: la demo no se toca. Lo que se afirma se calcula igual que
   * la app: los OPEX activos salen de la API; el número de bloques de un
   * año es fijo (13 meses porque el bloque de hoy y el de hoy + 12 meses
   * entran los dos; 2 años; 25 quincenas), y la cuenta que dice cada
   * renglón tiene que ser la de los renglones que abre. */
  const { ctx, pag, errores } = await pestana(undefined, true);
  await pag.goto(`${URL}/flujo`, { waitUntil: 'load' });
  await pag.locator('[data-bloque]').waitFor({ timeout: 20000 });

  const opex = filas(await api(pag, `/orgs/${ORG}/opex`)).filter((o) => o.activo);
  assert.ok(opex.length > 0, 'la demo trae OPEX activos: sin eso la pantalla no proyecta nada');
  assert.match(await pag.locator('[data-fuentes]').innerText(), new RegExp(`${opex.length} OPEX activo`), 'la nota dice cuántos OPEX entran');

  const cuantos = async (bloque, esperados) => {
    await pag.locator('[data-bloque]').selectOption(bloque);
    await pag.waitForFunction((n) => document.querySelectorAll('[data-fila-bloque]').length === n, esperados, { timeout: 10000 });
  };
  await cuantos('mes', 13);
  assert.match(await texto(pag), /por mes · 1 año/, 'el encabezado dice el bloque y el horizonte');
  await cuantos('anio', 2);
  await cuantos('quincena', 25);
  await cuantos('trimestre', 5);
  await cuantos('semestre', 3);
  await cuantos('semana', 53);

  /* El horizonte también cambia: a 3 meses por mes son 4 bloques. */
  await pag.locator('[data-horizonte]').selectOption('3');
  await cuantos('mes', 4);

  /* Un bloque con algo planeado se abre y enseña exactamente lo que dijo. */
  const boton = pag.locator('[data-abrir-bloque]:not([disabled])').first();
  await boton.waitFor({ timeout: 5000 });
  const dice = (await boton.innerText()).match(/· (\d+)$/);
  assert.ok(dice, `el renglón dice cuántas cosas trae: ${await boton.innerText()}`);
  assert.equal(await pag.locator('[data-planeado]').count(), 0, 'cerrado, no enseña nada');
  await boton.click();
  await pag.locator('[data-planeado]').first().waitFor({ timeout: 5000 });
  assert.equal(await pag.locator('[data-planeado]').count(), Number(dice[1]), 'abierto, enseña tantos como dijo');
  assert.match(await pag.locator('[data-planeado]').first().innerText(), /OPEX|Nómina|Orden|Compromiso con proveedor|Cobro/, 'y cada uno dice de qué clase es (desde el 6-oct la demo trae compromisos que nacen del cronograma)');
  await boton.click();
  await pag.waitForFunction(() => document.querySelectorAll('[data-planeado]').length === 0, null, { timeout: 5000 });

  /* Lo escogido se recuerda al volver. */
  await pag.goto(`${URL}/flujo`, { waitUntil: 'load' });
  await pag.locator('[data-bloque]').waitFor({ timeout: 20000 });
  assert.equal(await pag.locator('[data-bloque]').inputValue(), 'mes');
  assert.equal(await pag.locator('[data-horizonte]').inputValue(), '3');

  /* La nómina programada vive en Nómina, con el permiso de la raya: si la
   * API cierra la puerta, ni la tarjeta ni la nota la ofrecen; si la abre,
   * la tarjeta está y el formulario se abre (y NO se guarda: es la demo). */
  const puerta = await pag.evaluate(async () => (await fetch('/s101/orgs/demo/nomina/programa', { headers: { 'X-App': 'dash101' } })).status);
  await pag.goto(`${URL}/nomina`, { waitUntil: 'load' });
  if (puerta === 403) {
    await pag.getByText('Esto lo lleva alguien más').waitFor({ timeout: 20000 });
    assert.equal(await pag.locator('[data-nomina-programada]').count(), 0, 'sin permiso no hay tarjeta');
  } else {
    assert.equal(puerta, 200, 'la puerta de la nómina programada contesta');
    await pag.locator('[data-nomina-programada]').waitFor({ timeout: 20000 });
    if (await pag.locator('[data-editar-programa]').count()) await pag.locator('[data-editar-programa]').click();
    await pag.locator('[data-programa-monto]').waitFor({ timeout: 5000 });
    await pag.locator('[data-programa-frecuencia]').selectOption('quincenal');
    assert.equal(await pag.locator('[data-programa-dia]').count(), 0, 'la quincenal no pide día');
    await pag.locator('[data-programa-frecuencia]').selectOption('semanal');
    assert.equal(await pag.locator('[data-programa-dia]').count(), 1, 'la semanal sí');
  }

  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('16-oct: en la gráfica del flujo cada semana trae su propio globo, y la línea se ve sobre el fondo', async () => {
  /* Se vio en staging el 16-oct a 1920×1200: por semana, el eje usaba de
   * llave la etiqueta escrita abajo, que sólo existe una de cada cuatro
   * semanas. Las demás iban en "" y Recharts las juntaba en UNA categoría:
   * al pasar el ratón por cualquiera, el globo decía la primera («Semana del
   * 19 oct») y el punto se quedaba pegado a la izquierda. Aquí se pasa el
   * ratón por ocho puntos de izquierda a derecha: los ocho globos tienen que
   * decir ocho semanas distintas, y el punto activo tiene que avanzar con el
   * ratón. Ocho y no dos porque dos puntos fijos pueden caer justo en semanas
   * con etiqueta y pasar con el defecto puesto (se midió: pasaba). Con ocho,
   * las vacías se repiten y truena. Igual por quincena, que escribía una de
   * cada dos. SÓLO SE LEE. */
  const { ctx, pag, errores } = await pestana({ width: 1920, height: 1200 }, true);
  await pag.goto(`${URL}/flujo`, { waitUntil: 'load' });
  await pag.locator('[data-bloque]').waitFor({ timeout: 20000 });
  await pag.locator('[data-horizonte]').selectOption('12');

  const grafica = pag.locator('[data-grafica-flujo] .recharts-surface').first();
  const globo = pag.locator('[data-grafica-flujo] .recharts-tooltip-label');
  /** Pasa el ratón a esa fracción del ancho de la gráfica y lee el globo. */
  const globoEn = async (fraccion) => {
    const caja = await grafica.boundingBox();
    assert.ok(caja, 'la gráfica está pintada');
    await pag.mouse.move(caja.x + caja.width * fraccion, caja.y + caja.height / 2);
    await globo.waitFor({ state: 'visible', timeout: 5000 });
    return (await globo.innerText()).trim();
  };

  const punto = pag.locator('[data-grafica-flujo] .recharts-active-dot circle').first();
  for (const [bloque, patron] of [['semana', /^Semana del /], ['quincena', /quincena de /]]) {
    await pag.locator('[data-bloque]').selectOption(bloque);
    await pag.waitForTimeout(400);
    const globos = [];
    const xs = [];
    for (let k = 0; k < 8; k++) {
      globos.push(await globoEn(0.08 + k * 0.11));
      xs.push((await punto.boundingBox())?.x ?? -1);
    }
    for (const g of globos) assert.match(g, patron, `por ${bloque}, el globo dice el bloque: «${g}»`);
    assert.equal(new Set(globos).size, globos.length, `por ${bloque}, ocho puntos dan ocho globos distintos: ${globos.join(' · ')}`);
    assert.ok(xs.every((x, i) => i === 0 || x > xs[i - 1]), `por ${bloque}, el punto activo avanza con el ratón: ${xs.map((x) => x.toFixed(0)).join(', ')}`);
  }

  /* La línea, el punto y el texto del globo se leen sobre su fondo, sea el
   * tema que sea (oscuro el 8-oct, claro de Material 3 desde el 20-nov). Se
   * mide el contraste con los colores ya pintados, no con el código. */
  const colores = await pag.evaluate(() => {
    const rgb = (c) => (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    const luz = ([r, g, b]) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const contraste = (x, y) => { const [l1, l2] = [luz(rgb(x)), luz(rgb(y))].sort((p, q) => q - p); return (l1 + 0.05) / (l2 + 0.05); };
    const fondo = getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim() || 'rgb(247,249,255)';
    const linea = getComputedStyle(document.querySelector('[data-grafica-flujo] .recharts-line-curve')).stroke;
    const caja = document.querySelector('[data-grafica-flujo] .recharts-default-tooltip');
    const etiqueta = getComputedStyle(document.querySelector('[data-grafica-flujo] .recharts-tooltip-label')).color;
    return {
      linea: contraste(linea, fondo),
      etiqueta: contraste(etiqueta, getComputedStyle(caja).backgroundColor),
    };
  });
  assert.ok(colores.linea >= 3, `la línea se distingue del fondo (contraste ${colores.linea.toFixed(2)}, mínimo 3)`);
  assert.ok(colores.etiqueta >= 4.5, `el texto del globo se lee sobre el globo (contraste ${colores.etiqueta.toFixed(2)}, mínimo 4.5)`);

  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('un cobro se captura «falta facturar» y aparece en la lista de pendientes', async () => {
  /* Encargo de Mike del 20-sep. Se recorre lo que él hace: capturar un
   * ingreso diciendo que falta facturarlo, y encontrarlo en Fiscal → Falta la
   * factura, del lado de los COBROS.
   *
   * Los campos se buscan por lo que SON —`input[type=number]`, el `select`
   * que contiene la opción con ese id— y no por su etiqueta: las etiquetas de
   * este formulario no están ligadas a su campo con `htmlFor`, y buscarlas
   * con getByLabel tumbó el despliegue de las 05:56. */
  const { ctx, pag, errores } = await pestana({ width: 1280, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });

  // En la cuenta de pruebas, no en la primera de la lista: desde que la
  // empresa demo es una sola (1-oct), la primera es «Banco Demo», la de la
  // siembra, y cada corrida le dejaba movimientos.
  const { cuenta } = await cuentaDePruebas(pag);
  assert.ok(cuenta, 'la demo tiene al menos una cuenta');

  let cliente = filas(await api(pag, `/orgs/${ORG}/clientes`))
    .find((c) => c.nombre === CLIENTE_PRUEBAS);
  if (!cliente) {
    cliente = await api(pag, `/orgs/${ORG}/clientes`, { method: 'POST', body: { nombre: CLIENTE_PRUEBAS } });
  }
  const proyecto = await api(pag, `/orgs/${ORG}/proyectos`, {
    method: 'POST',
    body: { nombre: `Cobro ${Date.now().toString(36).slice(-5)}`, cliente_id: cliente.id, estado: 'activo' },
  });

  await pag.goto(`${URL}/movimientos/nuevo`, { waitUntil: 'load' });
  const campoMonto = pag.locator('input[type="number"]').first();
  await campoMonto.waitFor({ timeout: 25000 });

  await pag.getByRole('button', { name: /^Ingreso$/ }).click();
  await campoMonto.fill('12345');

  // Cada select se ubica por la opción que contiene: no depende del orden.
  await pag.locator(`select:has(option[value="${proyecto.id}"])`).first()
    .selectOption(proyecto.id, { timeout: 25000 });
  await pag.locator(`select:has(option[value="${cuenta.id}"])`).first().selectOption(cuenta.id);
  await pag.locator(`select:has(option[value="${cliente.id}"])`).first().selectOption(cliente.id);

  /* Un ingreso arranca fiscal y con la factura pendiente, que es lo que casi
     siempre pasa. Desde el 21-sep eso son DOS marcadores y no uno —Mike:
     «son 2 pasos: uno que indica si ese monto es facturado, y eso activa
     otro que dice si ya se facturó»—, así que se revisan los dos: que lleve
     factura, y que todavía no se haya expedido. */
  const lleva = pag.getByRole('button', { name: 'Sí, lleva factura' });
  await lleva.waitFor({ timeout: 20000 });
  assert.equal(await lleva.getAttribute('aria-pressed'), 'true',
    'un ingreso arranca como fiscal: se le desglosa IVA');
  const todaviaNo = pag.getByRole('button', { name: 'Todavía no' });
  await todaviaNo.waitFor({ timeout: 20000 });
  assert.equal(await todaviaNo.getAttribute('aria-pressed'), 'true',
    'y con la factura pendiente, no dada por hecha');

  /* 0.112.0 · «Buscar factura» (Mike, 19-nov-2026: «que revise en los CFDIs
     si alguno coincide o está cerca y los sugiera»): contesta con una lista
     o con que ninguna se acerca, nunca con un error. Luego se regresa a
     «Todavía no» para que el cobro siga esperando su factura. */
  await pag.getByRole('button', { name: 'Ya se expidió' }).click();
  await pag.getByRole('button', { name: 'Buscar factura' }).click();
  await pag.locator('[data-sugeridas], [data-sin-sugeridas]').first().waitFor({ timeout: 20000 });
  await todaviaNo.click();

  await pag.getByRole('button', { name: /^Registrar ingreso$/ }).click();
  await pag.waitForURL(/\/movimientos(\?|$)/, { timeout: 30000 });

  const pend = filas(await api(pag, `/orgs/${ORG}/fiscal/pendientes?tipo=ingreso`));
  const mio = pend.find((m) => m.monto === 12_345_00);
  assert.ok(mio, 'el cobro quedó esperando factura');
  assert.equal(mio.tipo, 'ingreso');

  await pag.goto(`${URL}/fiscal/pendientes`, { waitUntil: 'load' });
  await pag.getByText('Cobros que falta facturar').first().waitFor({ timeout: 25000 });

  console.log(`    un cobro de ${pesos2(12_345_00)} esperando factura`);
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('corregir un movimiento: se cambia el monto y el saldo se recalcula', async () => {
  /* Mike, 20-sep: «no hay manera de editar un movimiento, no puedo. necesito
   * corregir un movimiento». Antes había que borrarlo y recapturarlo. */
  const { ctx, pag, errores } = await pestana({ width: 1280, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });

  // En la cuenta de pruebas, no en la primera de la lista: desde que la
  // empresa demo es una sola (1-oct), la primera es «Banco Demo», la de la
  // siembra, y cada corrida le dejaba movimientos.
  const { cuenta } = await cuentaDePruebas(pag);
  let cliente = filas(await api(pag, `/orgs/${ORG}/clientes`))
    .find((c) => c.nombre === CLIENTE_PRUEBAS);
  if (!cliente) {
    cliente = await api(pag, `/orgs/${ORG}/clientes`, { method: 'POST', body: { nombre: CLIENTE_PRUEBAS } });
  }

  // Un cobro capturado con un cero de más, que es el error de verdad.
  const mov = await api(pag, `/orgs/${ORG}/movimientos`, {
    method: 'POST',
    body: {
      tipo: 'ingreso', monto: 90_000_00, fecha: '2026-03-18',
      cuenta_id: cuenta.id, contraparte_tipo: 'cliente', contraparte_id: cliente.id,
      contraparte_nombre: cliente.nombre, descripcion: 'Con un cero de mas',
    },
  });

  await pag.goto(`${URL}/movimientos/${mov.id}/editar`, { waitUntil: 'load' });
  const campoMonto = pag.locator('input[type="number"]').first();
  await campoMonto.waitFor({ timeout: 25000 });
  assert.equal(await campoMonto.inputValue(), '90000', 'llega prellenado con lo que había');

  /* Este movimiento NO tiene proyecto a propósito: es el caso que tumbó el
   * despliegue de las 06:10. El proyecto es obligatorio al capturar un
   * ingreso, y al corregir eso bloqueaba el envío del formulario en
   * silencio —se le picaba a «Guardar cambios» y no pasaba nada—. */
  await campoMonto.fill('9000');
  await pag.getByRole('button', { name: /^Guardar cambios$/ }).click();
  try {
    await pag.waitForURL(/\/movimientos(\?|$)/, { timeout: 30000 });
  } catch (e) {
    // Si no navegó, se dice POR QUÉ: lo que quedó en pantalla. Un timeout
    // pelón obliga a adivinar, y adivinar ya costó dos despliegues.
    const enPantalla = (await texto(pag)).replace(/\s+/g, ' ').slice(0, 400);
    assert.fail(`no guardó. La pantalla decía: ${enPantalla}`);
  }

  const d = await api(pag, `/orgs/${ORG}/movimientos/${mov.id}`);
  assert.equal(d.monto, 9_000_00, 'quedó corregido');
  assert.equal(d.descripcion, 'Con un cero de mas', 'y lo que no se tocó no se perdió');

  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('corregir un movimiento SIN contraparte: el botón no se queda apagado', async () => {
  /* Mike, 20-sep: «cuando quiero editar un movimiento, a la hora de guardar
   * no me hace nada». Sin mensaje: nada.
   *
   * Un movimiento puede no tener contraparte de a de veras —un ajuste, un
   * gasto fijo, la caseta, algo importado— y el formulario lo daba por
   * imposible sin decirlo: el botón de guardar se apagaba cuando faltaba la
   * contraparte, y un botón apagado sin explicación se ve igual que uno
   * descompuesto.
   *
   * Esto no lo puede atrapar una prueba de datos: la escritura SÍ acepta el
   * cambio (se mide en pruebas/editar-sin-contraparte.spec.ts). Lo que
   * estorbaba era la pantalla, y la pantalla sólo se ve con un navegador. */
  const { ctx, pag, errores } = await pestana({ width: 390, height: 844 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });

  // En la cuenta de pruebas, no en la primera de la lista: desde que la
  // empresa demo es una sola (1-oct), la primera es «Banco Demo», la de la
  // siembra, y cada corrida le dejaba movimientos.
  const { cuenta } = await cuentaDePruebas(pag);
  const mov = await api(pag, `/orgs/${ORG}/movimientos`, {
    method: 'POST',
    body: {
      tipo: 'egreso', monto: 4_500_00, fecha: '2026-03-24',
      cuenta_id: cuenta.id, contraparte_tipo: 'otro', contraparte_id: null,
      contraparte_nombre: 'Caseta', descripcion: 'Sin proveedor',
    },
  });

  await pag.goto(`${URL}/movimientos/${mov.id}/editar`, { waitUntil: 'load' });
  const campoMonto = pag.locator('input[type="number"]').first();
  await campoMonto.waitFor({ timeout: 25000 });

  /* El botón SÍ se apaga un instante: mientras cargan los catálogos de la
   * empresa. Eso está bien y es corto. Lo que no puede pasar —el defecto de
   * Mike— es que se quede apagado para siempre porque falta un dato.
   *
   * Así que no se mira una vez: se espera a que encienda, y si no enciende
   * se dice QUÉ QUEDÓ EN PANTALLA. La primera versión de esta prueba miraba
   * al instante y salía roja con el arreglo puesto, que es la peor clase de
   * prueba: una que dice que no sirve algo que sí sirve. */
  const boton = pag.getByRole('button', { name: /^Guardar cambios$/ });
  let encendio = false;
  for (let i = 0; i < 80 && !encendio; i++) {
    encendio = !(await boton.isDisabled());
    if (!encendio) await pag.waitForTimeout(250);
  }
  if (!encendio) {
    const enPantalla = (await texto(pag)).replace(/\s+/g, ' ').slice(0, 400);
    assert.fail(`el botón de guardar se quedó apagado. La pantalla decía: ${enPantalla}`);
  }

  await campoMonto.fill('5200');
  await boton.click();
  try {
    await pag.waitForURL(/\/movimientos(\?|$)/, { timeout: 30000 });
  } catch (e) {
    const enPantalla = (await texto(pag)).replace(/\s+/g, ' ').slice(0, 400);
    assert.fail(`no guardó. La pantalla decía: ${enPantalla}`);
  }

  const d = await api(pag, `/orgs/${ORG}/movimientos/${mov.id}`);
  assert.equal(d.monto, 5_200_00, 'quedó corregido');
  // Y no se le inventó un proveedor con tal de poder guardar: un pago
  // atribuido a quien nunca lo cobró es peor que no poder corregirlo.
  assert.equal(d.contraparte_id, null, 'sigue sin contraparte');
  assert.equal(d.contraparte_nombre, 'Caseta', 'y conserva a quién se le pagó');

  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('el archivo de la factura: se escoge y se ve antes de guardar', async () => {
  /* Mike, 20-sep: «quiero poder arrastrar los archivos para subirlos. Y que
   * me muestre un preview del archivo abajo».
   *
   * Aquí se mide el camino que un navegador automatizado puede recorrer de
   * verdad: escoger el archivo y ver que la pantalla lo reconoce y lo pinta.
   * Arrastrar es el mismo `input` por debajo —el área es su etiqueta—, así
   * que si esto pasa, el otro camino entrega el mismo archivo. */
  const { ctx, pag, errores } = await pestana();
  await entrar(pag, CORREO);

  const cta = filas(await api(pag, `/orgs/${ORG}/cuentas`))
    .find((c) => c.nombre === CUENTA_PRUEBAS)
    ?? await api(pag, `/orgs/${ORG}/cuentas`, { method: 'POST', body: { nombre: CUENTA_PRUEBAS, tipo: 'banco' } });
  const mov = await api(pag, `/orgs/${ORG}/movimientos`, {
    method: 'POST',
    body: { tipo: 'egreso', monto: 1_160_00, fecha: '2026-09-16',
            cuenta_id: cta.id, descripcion: 'Con factura por colgar' },
  });

  await pag.goto(`${URL}/movimientos/${mov.id}/editar`, { waitUntil: 'load' });
  try {
    await pag.getByRole('button', { name: 'Sí, lleva factura' }).waitFor({ timeout: 30000 });
  } catch {
    assert.fail(`no cargó la pantalla de editar. Decía: ${(await texto(pag)).replace(/\s+/g, ' ').slice(0, 300)}`);
  }

  /* NO se marca «ya se expidió» antes de colgar el archivo, y eso es parte
     de lo que se mide: el comprobante se cuelga del MOVIMIENTO, no de la
     factura. Hasta el 21-sep el control vivía dentro del bloque del CFDI y
     había que decir que ya se había facturado —que es mentira— para poder
     adjuntar una ficha de transferencia. Mike lo reportó y por eso salió de
     ahí; si alguien lo regresa, este paso se cae. */
  const entrada = pag.locator('#archivo-factura');
  await entrada.waitFor({ state: 'attached', timeout: 15000 });
  await entrada.setInputFiles({
    name: 'factura-de-prueba.xml',
    mimeType: '',   // como llega arrastrado desde el explorador: sin tipo
    buffer: Buffer.from('<?xml version="1.0"?>\n<Comprobante Total="1160.00"/>', 'utf8'),
  });

  /* Lo que importa: que la pantalla lo haya tomado —a pesar de venir sin
   * tipo— y que enseñe qué se va a colgar. */
  await pag.getByText('factura-de-prueba.xml', { exact: false }).first().waitFor({ timeout: 15000 });
  const dice = await texto(pag);
  assert.ok(/Comprobante|1160/.test(dice), `la vista previa enseña el contenido; decía: ${dice.replace(/\s+/g, ' ').slice(0, 300)}`);

  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

/* ═══════════════ 6b · las partidas como pestañas de un libro ═══════════════
 *
 * Mike, 29-sep: «dividir por partidas (grupos de cotizaciones) los ítems. Ir
 * poniendo nuevos grupos de ítems que se van autorizando (…) pestañas, tipo
 * los libros de Excel. Como si fueran folders.»
 *
 * Las pestañas existían desde el 20-sep pero sólo salían con más de una
 * partida, y como todo caía en «Sin partida», nadie las veía. Se camina lo
 * que él pidió: la barra a la vista, «+» para abrir una pestaña, mover un
 * ítem a ella, renombrarla, y capturar un ítem nuevo directo en ella. */

test('1-oct: el líquido es el saldo que suma la API; la cuenta abre con su historial, el último arriba; un gasto general no lleva proyecto', async () => {
  /* Mike, 1-oct: «ya hay movimientos por más de 70,000 de egresos y el total
   * sigue sin contarlos» (el tope de 500 dejaba fuera lo de hoy), «cuando me
   * meto a una cuenta, quiero ver el historial de los movimientos de esa
   * cuenta», «el que esté hasta arriba es el último que se hizo» y «debe
   * haber un concepto de gastos generales en el tipo de egreso». */
  const { ctx, pag, errores } = await pestana({ width: 1280, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  const { cuenta } = await cuentaDePruebas(pag);

  // ── un gasto general, de hoy, por la API: sin proyecto y con su categoría ──
  const hoy = new Date().toISOString().slice(0, 10);
  const gasto = await api(pag, `/orgs/${ORG}/movimientos`, {
    method: 'POST',
    body: {
      tipo: 'egreso', monto: 7_000_00, fecha: hoy, cuenta_id: cuenta.id,
      contraparte_tipo: 'otro', categoria: 'gasto_general', descripcion: 'Renta del taller (navegador)',
    },
  });
  assert.equal(gasto.proyecto_id ?? null, null, 'sin proyecto');

  // ── el líquido del inicio es la suma de `saldo` que manda la API (0.60.0), no una lista con tope ──
  const cuentas = filas(await api(pag, `/orgs/${ORG}/cuentas`));
  const mia = cuentas.find((c) => c.id === cuenta.id);
  assert.equal(typeof mia.saldo, 'number', 'la API manda el saldo de la cuenta (contrato 0.60.0)');
  const liquido = cuentas.reduce((t, c) => t + c.saldo, 0);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  const hero = pag.locator('[data-capital="liquido"]');
  await hero.waitFor({ timeout: 30000 });
  await pag.waitForFunction((e) => document.querySelector('[data-capital="liquido"]')?.innerText.includes(e), pesos0(liquido), { timeout: 30000 })
    .catch(async () => assert.fail(`el líquido debía ser ${pesos0(liquido)} y la pantalla dice: ${(await hero.innerText()).replace(/\s+/g, ' ').slice(0, 200)}`));

  // ── 20-nov-2026 · el número grande es el saldo por cobrar de los proyectos abiertos, sin IVA ──
  // Todos: la demo de staging pasó de 500 proyectos y la pantalla ya los lee completos (8-dic-2026).
  const proys = filas(await api(pag, `/orgs/${ORG}/proyectos?limite=5000`));
  const saldoGeneral = proys
    .filter((p) => p.estado !== 'cerrado' && p.estado !== 'planeando' && !(p.n_conceptos !== undefined && Number(p.n_conceptos) === 0))
    .reduce((t, p) => t + Math.max(0, (p.precio_venta ?? 0) - (p.cobrado_sin_iva ?? p.cobrado ?? 0)), 0);
  const grande = pag.locator('[data-saldo-general]');
  await grande.waitFor({ timeout: 30000 });
  await pag.waitForFunction((e) => document.querySelector('[data-saldo-general]')?.innerText.includes(e), pesos0(saldoGeneral), { timeout: 30000 })
    .catch(async () => assert.fail(`el saldo general debía ser ${pesos0(saldoGeneral)} y la pantalla dice: ${(await grande.innerText()).replace(/\s+/g, ' ').slice(0, 200)}`));
  assert.ok(/text-4xl/.test(await grande.locator('p').nth(1).getAttribute('class')), 'y es la cifra grande');

  // ── la cuenta abre con su historial, y el de hoy está hasta arriba ──
  await pag.goto(`${URL}/cuentas/${cuenta.id}`, { waitUntil: 'load' });
  const historial = pag.locator('[data-movimientos-cuenta]');
  await historial.waitFor({ timeout: 30000 });
  await pag.locator('[data-mov]').first().waitFor({ timeout: 30000 });
  const primero = await pag.locator('[data-mov]').first().getAttribute('data-mov');
  assert.equal(primero, gasto.id, 'el último capturado queda hasta arriba de la cuenta');
  const porApi = filas(await movimientosDe(pag, `cuenta_id=${cuenta.id}`))
    .sort((a, b) => (b.fecha > a.fecha ? 1 : b.fecha < a.fecha ? -1 : b.creado_at > a.creado_at ? 1 : -1));
  assert.equal(porApi[0].id, gasto.id, 'y es el mismo que la API dice que es el más reciente');
  assert.ok((await historial.innerText()).includes('Renta del taller (navegador)'), 'con su concepto');
  assert.equal(await pag.locator('[data-seccion="editar"]').count(), 0, 'el formulario de la cuenta NO está a la vista al entrar');
  await pag.locator('[data-editar]').click();
  await pag.locator('[data-seccion="editar"] #saldo-inicial').waitFor({ timeout: 10000 });
  assert.equal(await pag.locator('#saldo-inicial').inputValue(), String(cuenta.saldo_inicial / 100), 'y al pedirlo, trae el saldo inicial');

  // ── en la lista general, con su marca, y el filtro «Gastos generales» lo aísla ──
  await pag.goto(`${URL}/movimientos`, { waitUntil: 'load' });
  const marca = pag.locator(`[data-orden-de="${gasto.id}"], [data-gasto-general]`).first();
  await marca.waitFor({ timeout: 30000 });
  await pag.getByRole('button', { name: 'Gastos generales' }).click();
  await pag.waitForFunction(() => document.body.innerText.includes('Renta del taller (navegador)'), null, { timeout: 20000 });
  assert.ok((await texto(pag)).includes('Renta del taller (navegador)'), 'el filtro lo enseña');

  // ── al corregirlo, la marca viene puesta y el proyecto no se ofrece ──
  await pag.goto(`${URL}/movimientos/${gasto.id}/editar`, { waitUntil: 'load' });
  const casilla = pag.locator('#gasto-general');
  await casilla.waitFor({ timeout: 25000 });
  assert.equal(await casilla.isChecked(), true, 'la marca de gasto general viene puesta');
  /* Se mira el campo, no el texto «Proyecto»: en esa pantalla hay más de
   * un texto que empieza así (corrida 36905113064: 1 !== 0). */
  assert.equal(await pag.locator('[data-campo="proyecto"]').count(), 0, 'y no se pide proyecto');
  await casilla.uncheck();
  await pag.locator('[data-campo="proyecto"]').waitFor({ timeout: 10000 });
  await casilla.check();
  await pag.getByRole('button', { name: /^Guardar cambios$/ }).click();
  await pag.waitForURL(/\/movimientos(\?|$)/, { timeout: 30000 });
  const d = await api(pag, `/orgs/${ORG}/movimientos/${gasto.id}`);
  assert.equal(d.categoria, 'gasto_general', 'sigue siendo gasto general');
  assert.equal(d.proyecto_id ?? null, null, 'y sigue sin proyecto');

  console.log(`    gasto general de ${pesos2(7_000_00)} en ${CUENTA_PRUEBAS}, líquido ${pesos0(liquido)}`);
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('1-oct: la pantalla del cliente abre con su estado de cuenta, con PDF, Excel y «por proyecto»; los datos se editan sólo al pedirlo', async () => {
  /* Mike, 1-oct: «no debo poder editar luego luego sus datos, sino ver su
   * estado de cuenta completo… y debo poder exportar su estado de cuenta
   * general y por proyecto». */
  const { ctx, pag, errores } = await pestana({ width: 1280, height: 900 }, true);
  await pag.goto(`${URL}/dashboard`, { waitUntil: 'load' });
  let cliente = filas(await api(pag, `/orgs/${ORG}/clientes`)).find((c) => c.nombre === CLIENTE_PRUEBAS);
  if (!cliente) cliente = await api(pag, `/orgs/${ORG}/clientes`, { method: 'POST', body: { nombre: CLIENTE_PRUEBAS } });

  await pag.goto(`${URL}/clientes/${cliente.id}`, { waitUntil: 'load' });
  const estado = pag.locator('[data-seccion="estado"]');
  await estado.waitFor({ timeout: 30000 });
  await pag.waitForFunction((n) => document.querySelector('[data-seccion="estado"]')?.innerText.includes(n), cliente.nombre, { timeout: 30000 });
  assert.equal(await pag.locator('[data-seccion="editar"]').count(), 0, 'el formulario NO está a la vista al entrar');
  assert.equal(await pag.locator(`[data-pdf-cliente][href="/imprimir/cliente/${cliente.id}"]`).count(), 1, 'el PDF del general: el documento formal');
  const excel = pag.locator('[data-excel-cliente]');
  assert.ok((await excel.getAttribute('href')).endsWith(`/clientes/${cliente.id}/estado.xlsx`), 'el Excel del general lo arma la API');
  const estadoApi = await api(pag, `/orgs/${ORG}/clientes/${cliente.id}/estado-de-cuenta`);
  assert.equal(await pag.locator('[data-estado-proyecto]').count(), estadoApi.proyectos.filter((p) => p.precio_venta !== 0 || p.cobrado !== 0).length, 'cada proyecto con movimiento lleva a su propio estado de cuenta');

  await pag.locator('[data-editar]').click();
  const editar = pag.locator('[data-seccion="editar"]');
  await editar.waitFor({ timeout: 10000 });
  assert.equal(await pag.locator('#cliente-nombre').inputValue(), cliente.nombre, 'y al pedirlo, el formulario trae sus datos');

  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('8-oct: los préstamos de investor101 salen en el flujo y en «Préstamos», en pesos y con lo que dice la API (sólo lectura)', async () => {
  /* Mike, 8-oct: «esto se tiene que reflejar en la proyección de flujos de
   * dash», y los pagos a inversionistas se registran aquí.
   *
   * SÓLO SE LEE: la demo no se toca (pagar y confirmar depósitos se miden
   * en `inversion-api.spec.ts`, con una empresa propia). Lo que se afirma
   * se le pregunta a la API con la misma galleta: cuántos pagos y depósitos
   * hay, y cuánto suman EN PESOS. Si la pantalla dijera centavos, la suma
   * saldría cien veces mayor y aquí truena. */
  const { ctx, pag, errores } = await pestana(undefined, true);
  await pag.goto(`${URL}/flujo`, { waitUntil: 'load' });
  await pag.locator('[data-fuentes]').waitFor({ timeout: 20000 });
  const flujo = await api(pag, `/orgs/${ORG}/inversion/flujo`);
  const dice = await pag.locator('[data-prestamos-dice]').innerText();
  if (flujo.pagos.length + flujo.depositos.length > 0) {
    assert.match(dice, new RegExp(`^${flujo.pagos.length} pago`), `la nota del flujo cuenta los pagos a inversionistas: «${dice}»`);
  } else {
    assert.match(dice, /Ningún préstamo de patron101 pendiente/, `sin préstamos, la nota lo dice: «${dice}»`);
  }
  assert.doesNotMatch(dice, /no entran/, 'quien dirige la empresa sí los ve');

  await pag.goto(`${URL}/inversion`, { waitUntil: 'load' });
  await pag.locator('[data-total-prestamos]').waitFor({ timeout: 20000 });
  const pagos = filas(await api(pag, `/orgs/${ORG}/inversion/pagos`));
  const centavos = pagos.reduce((s, g) => s + g.total, 0);
  const pintado = Number((await pag.locator('[data-total-prestamos]').innerText()).replace(/[^0-9.]/g, ''));
  assert.equal(pintado, centavos / 100, `«Hay por pagar» está en pesos: ${pintado} contra ${centavos} centavos`);
  assert.equal(await pag.locator('[data-pago]').count(), pagos.length, 'un renglón por pago pendiente');
  assert.equal(await pag.locator('[data-deposito]').count(), flujo.depositos.length, 'un renglón por depósito por confirmar');
  assert.equal(await pag.locator('aside button[title="Préstamos"]').count(), 1, 'el menú trae «Préstamos»');

  await pag.setViewportSize({ width: 390, height: 844 });
  const barrido = await pag.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(barrido <= 1, `a 390 puntos «Préstamos» no barre a lo ancho (${barrido} px)`);

  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('20-nov: en Compras cada orden dice de qué proyecto es, o que es gasto general (sólo lectura)', async () => {
  /* Mike, 20-nov-2026, pidiendo un reembolso: «no hay un lugar donde diga de
   * qué proyecto es». El proyecto se escogía al pedir y después ninguna
   * pantalla lo enseñaba. Aquí se mide la de quien paga: cada renglón de
   * Compras dice el proyecto que dice la API (`proyecto_nombre`, 0.113.0), y
   * el que no es de ninguno dice «Gasto general» —no se queda callado—.
   * SÓLO SE LEE. */
  const { ctx, pag, errores } = await pestana(undefined, true);
  await pag.goto(`${URL}/ordenes`, { waitUntil: 'load' });
  await pag.locator('[data-orden]').first().waitFor({ timeout: 20000 });
  const buzon = filas(await api(pag, `/orgs/${ORG}/ordenes/buzon`));
  assert.ok(buzon.length > 0, 'la demo tiene órdenes en el buzón');
  assert.ok(buzon.every((o) => 'proyecto_nombre' in o), 'la API manda `proyecto_nombre` en cada orden del buzón');
  let conProyecto = 0, generales = 0;
  for (const o of buzon.slice(0, 12)) {
    const fila = pag.locator(`[data-orden="${o.id}"]`).first();
    const dice = (await fila.locator('[data-proyecto]').first().innerText()).trim();
    if (o.proyecto_nombre) { conProyecto++; assert.equal(dice, o.proyecto_nombre, `${o.folio} dice su proyecto`); }
    else { generales++; assert.equal(dice, 'Gasto general', `${o.folio} no es de un proyecto y lo dice`); }
    // El contrario: nunca las dos cosas, ni el nombre de otro proyecto.
    assert.equal(await fila.locator('[data-proyecto]').count(), 1, `${o.folio} lo dice una sola vez`);
    // 7-dic: en un renglón, con el ícono de compra o reembolso.
    assert.equal(await fila.locator(`[data-tipo="${o.tipo}"]`).count(), 1, `${o.folio} trae su ícono de ${o.tipo}`);
    // 8-dic: y sus columnas de # de orden y concepto.
    assert.equal((await fila.locator('[data-folio]').innerText()).trim(), o.folio, `${o.folio} dice su número de orden`);
    assert.equal((await fila.locator('[data-concepto]').innerText()).trim(), o.concepto.trim(), `${o.folio} dice su concepto`);
    const { height } = await fila.boundingBox();
    assert.ok(height < 60, `${o.folio} cabe en un renglón (${height}px)`);
  }
  /* 7-dic: filtrar lo pendiente por proyecto deja sólo las de ese proyecto. */
  const elegido = buzon[0].proyecto_nombre || 'Gasto general';
  await pag.locator('[data-filtros-por-pagar] [aria-label=Proyecto]').selectOption(elegido);
  const esperadas = buzon.filter((o) => (o.proyecto_nombre || 'Gasto general') === elegido).length;
  const porPagar = pag.locator('[data-seccion="por-pagar"]');
  await pag.waitForFunction((n) => document.querySelector('[data-seccion="por-pagar"]')?.getAttribute('data-cuantas') === String(n), esperadas, { timeout: 5000 });
  assert.equal(await porPagar.locator('[data-orden]').count(), esperadas, `el filtro «${elegido}» deja ${esperadas}`);
  for (const d of await porPagar.locator('[data-proyecto]').allInnerTexts()) assert.equal(d.trim(), elegido, 'y todas son de ese proyecto');
  /* El detalle lo dice también, con liga al proyecto cuando lo tiene. */
  const una = buzon.find((o) => o.proyecto_nombre) ?? buzon[0];
  await pag.goto(`${URL}/ordenes/${una.id}`, { waitUntil: 'load' });
  const linea = pag.locator('[data-proyecto-de-la-orden]');
  await linea.waitFor({ timeout: 20000 });
  if (una.proyecto_nombre) {
    assert.match(await linea.innerText(), new RegExp(una.proyecto_nombre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'el detalle dice el proyecto');
    assert.equal(await linea.locator('a').getAttribute('href'), `/proyectos/${una.proyecto_id}`, 'y lleva a él');
  } else {
    assert.match(await linea.innerText(), /Gasto general, no es de un proyecto/, 'el detalle dice que es gasto general');
  }
  console.log(`    Compras: ${conProyecto} con proyecto y ${generales} de gasto general, de ${Math.min(12, buzon.length)} revisadas`);
  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('20-nov: patron101 vive en «Préstamos»: sus fichas abren, una ronda se simula con la cuenta de la API, y lo que se crea se borra', async () => {
  /* Mike, 20-nov-2026: «hay que meter patron101 a dash también. Igual que
   * bill101». Lo de quien dirige —rondas, ofertas, préstamos, directorio,
   * ajustes— se rehízo aquí, bajo «Préstamos».
   *
   * EN LA DEMO NO SE DEJA NADA: lo que esta prueba crea (una ronda en
   * borrador, una persona en el directorio) lo borra ella misma, y se le
   * pregunta a la API que ya no esté. El camino largo —abrir, avisar,
   * aceptar una oferta, marcar el depósito, editar la tabla, el pagaré,
   * cancelar— deja préstamos que no se pueden borrar, y por eso se midió
   * contra una API local con su propia base (57 comprobaciones, 20-nov), no
   * aquí.
   *
   * Lo que sí se afirma aquí es lo que más importa de patron101: que la
   * tabla que se ve mientras se teclea NO la calcula la pantalla. Se le
   * pregunta a la API lo mismo y tiene que decir lo mismo. */
  const { ctx, pag, errores } = await pestana(undefined, true);
  const marca = Date.now().toString(36).slice(-5);
  const crudo = (ruta, method = 'GET') => pag.evaluate(async ([ruta, method]) => {
    const r = await fetch(`/s101${ruta}`, { method, headers: { 'X-App': 'dash101' }, credentials: 'include' });
    return r.status;
  }, [ruta, method]);
  const lista = () => pag.locator('main [data-lista="1"]').first().waitFor({ timeout: 20000 });

  await pag.goto(`${URL}/inversion`, { waitUntil: 'load' });
  await pag.locator('[data-total-prestamos]').waitFor({ timeout: 20000 });
  const fichas = (await pag.locator('[data-fichas-prestamos] a').allInnerTexts()).map((t) => t.replace(/\s*\d+\s*$/, '').trim());
  assert.deepEqual(fichas, ['Inicio', 'Rondas', 'Préstamos', 'Inversionistas', 'Ajustes'], 'las cinco secciones de patron101 son las fichas de «Préstamos»');
  assert.equal(await pag.locator('[data-rondas-abiertas]').count(), 1, '«Inicio» trae las rondas abiertas');
  assert.equal(await pag.locator('a[href*="patron"], a[href*="investor101"]').count(), 0, 'ya nada manda a patron101 a quien dirige');

  /* Una ronda: la tabla en vivo es la de la API. */
  await pag.goto(`${URL}/inversion/rondas/nueva`, { waitUntil: 'load' });
  const forma = pag.locator('[data-form-ronda]');
  await forma.locator('[name=nombre]').waitFor({ timeout: 20000 });
  await forma.locator('[name=nombre]').fill(`Del navegador ${marca}`);
  await forma.locator('[name=meta]').fill('90,000');
  await forma.locator('[name=tasa]').fill('2.5');
  await pag.locator('[data-tabla-simulada]').waitFor({ timeout: 15000 });
  const condiciones = {
    tipo_tasa: 'mensual', tasa_pb: 250, esquema: 'unico', monto: 1_000_000,
    fecha_inicio: await forma.locator('[name=fecha_inicio]').inputValue(),
    fecha_vencimiento: await forma.locator('[name=fecha_vencimiento]').inputValue(),
  };
  const simulada = await api(pag, `/orgs/${ORG}/inversion/simular`, { method: 'POST', body: condiciones });
  /* La tabla se vuelve a simular 350 ms después de la última tecla: se espera
   * a que la pantalla traiga la cuenta con la tasa escrita, no la de antes
   * (el 20-nov en staging se leyó la de 0 % un instante antes). */
  const leer = () => pag.locator('[data-total-simulado]').innerText().then((t) => Number(t.split('\n')[0].replace(/[^0-9.]/g, '')));
  await pag.waitForFunction((e) => {
    const t = document.querySelector('[data-total-simulado]')?.textContent ?? '';
    return Number((t.match(/[\d,]+\.\d{2}/) || ['0'])[0].replace(/,/g, '')) === e;
  }, simulada.totales.total / 100, { timeout: 15000 }).catch(() => {});
  const pintado = await leer();
  assert.equal(pintado, simulada.totales.total / 100, `por cada $10,000, la pantalla dice lo que dice la API: ${pintado} contra ${simulada.totales.total} centavos`);
  assert.ok(simulada.totales.interes > 0, 'y con tasa hay interés: la tabla no es un eco del monto');
  /* El contrario: sin tasa escrita no hay con qué simular… con 0 % el total es el monto. */
  await forma.locator('[name=tasa]').fill('0');
  await pag.waitForFunction(() => /\$10,000\.00/.test(document.querySelector('[data-total-simulado]')?.textContent ?? ''), null, { timeout: 15000 });

  await forma.locator('[name=tasa]').fill('2.5');
  await forma.locator('[data-guardar-ronda]').click();
  await pag.waitForURL(/\/inversion\/rondas\/(?!nueva)[^/]+$/, { timeout: 20000 });
  await pag.locator('[data-ronda]').waitFor({ timeout: 20000 });
  const ronda = pag.url().split('/').pop();
  assert.equal(await pag.locator('[data-ronda]').getAttribute('data-estado'), 'borrador', 'la ronda nace en borrador: nadie de afuera la ve');
  assert.equal((await api(pag, `/orgs/${ORG}/inversion/rondas/${ronda}`)).tasa_pb, 250, 'y la API la guardó con su tasa en puntos base');
  pag.once('dialog', (d) => d.accept());
  await pag.locator('[data-hacer="borrar"]').click();
  await pag.waitForURL(/\/inversion\/rondas$/, { timeout: 20000 });
  assert.equal(await crudo(`/orgs/${ORG}/inversion/rondas/${ronda}`), 404, 'el borrador se borró: la demo queda como estaba');

  /* El directorio: alta, ficha, y fuera. */
  await pag.goto(`${URL}/inversion/inversionistas`, { waitUntil: 'load' });
  await lista();
  await pag.locator('[data-ver="uno"]').click();
  const alta = pag.locator('[data-alta="uno"]');
  await alta.locator('[name=nombre]').fill(`Del navegador ${marca}`);
  await alta.locator('[name=clabe]').fill('123');
  await alta.locator('[data-guardar-persona]').click();
  await alta.getByRole('alert').waitFor({ timeout: 10000 });
  assert.match(await alta.getByRole('alert').innerText(), /18 dígitos/, 'una CLABE corta se rechaza con las palabras de la API');
  await alta.locator('[name=clabe]').fill('');
  await alta.locator('[data-guardar-persona]').click();
  const renglon = pag.locator('[data-directorio] a').filter({ hasText: `Del navegador ${marca}` });
  await renglon.waitFor({ timeout: 15000 });
  await renglon.click();
  await pag.locator('[data-inversionista]').waitFor({ timeout: 20000 });
  const persona = await pag.locator('[data-inversionista]').getAttribute('data-inversionista');
  assert.match(await pag.locator('[data-inversionista]').innerText(), /Todavía no ha prestado: es prospecto/, 'la ficha de quien no ha prestado lo dice');
  pag.once('dialog', (d) => d.accept());
  await pag.locator('[data-borrar]').click();
  await pag.waitForURL(/\/inversion\/inversionistas$/, { timeout: 20000 });
  assert.equal(await crudo(`/orgs/${ORG}/inversion/inversionistas/${persona}`), 404, 'la persona se borró: la demo queda como estaba');

  /* Las otras dos secciones abren. */
  for (const [ruta, dice] of [['/inversion/prestamos', /Préstamo directo/], ['/inversion/ajustes', /Cómo se hace la cuenta/]]) {
    await pag.goto(`${URL}${ruta}`, { waitUntil: 'load' });
    await lista();
    assert.match(await texto(pag), dice, `${ruta} abre`);
  }

  /* Si la demo tiene algún préstamo, su ficha abre y el pagaré se arma en el
   * navegador (jsPDF, del propio origen). SÓLO SE LEE. */
  const prestamos = filas(await api(pag, `/orgs/${ORG}/inversion/prestamos`));
  if (prestamos.length) {
    await pag.goto(`${URL}/inversion/prestamos/${prestamos[0].id}`, { waitUntil: 'load' });
    await pag.locator('[data-prestamo]').waitFor({ timeout: 20000 });
    assert.ok(await pag.locator('[data-tabla-de-pagos] tbody tr').count() >= 1, 'la ficha del préstamo trae su tabla de pagos');
    const bajada = pag.waitForEvent('download', { timeout: 30000 });
    await pag.locator('[data-pagare]').click();
    const { size } = await stat(await (await bajada).path());
    assert.ok(size > 3000, `el pagaré se baja en PDF: ${size} bytes`);
  }
  console.log(`    Préstamos: 5 fichas; por cada $10,000 al 2.5 % mensual regresan ${pesos2(simulada.totales.total)} (lo dijo la API); ${prestamos.length} préstamo(s) en la demo`);

  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('20-nov: el tema es Material Design 3 en claro: fondo, botón en píldora del color primario, y el menú marca dónde estás', async () => {
  /* Mike, 20-nov-2026: «Rediseña el look and feel de la interfaz de dash101»
   * con dos artículos de Material Design 3 (tema por color semilla y botones
   * redondeados); con botones escogió el fondo claro. Aquí se mide lo
   * PINTADO, no el código: que el fondo sea claro y la letra oscura, que el
   * botón relleno sea una píldora del color primario con letra que se lea,
   * que el de contorno no tenga relleno, y que el cajón de navegación marque
   * la pantalla en la que estás —y sólo ésa— con el contenedor primario.
   * SÓLO SE LEE. */
  const { ctx, pag, errores } = await pestana({ width: 1440, height: 900 }, true);
  await pag.goto(`${URL}/movimientos`, { waitUntil: 'load' });
  await pag.getByRole('link', { name: 'Registrar' }).waitFor({ timeout: 20000 });
  const m = await pag.evaluate(() => {
    const rgb = (c) => (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    const luz = (c) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      const [r, g, b] = rgb(c); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const contraste = (x, y) => { const [l1, l2] = [luz(x), luz(y)].sort((p, q) => q - p); return (l1 + 0.05) / (l2 + 0.05); };
    const de = (el) => getComputedStyle(el);
    const botones = [...document.querySelectorAll('main button, main a')];
    const relleno = botones.find((b) => b.textContent.trim() === 'Registrar');
    const contorno = botones.find((b) => b.textContent.trim() === 'Ingreso');
    const menu = [...document.querySelectorAll('aside button')];
    return {
      fondo: luz(de(document.body).backgroundColor),
      letra: contraste(de(document.body).color, de(document.body).backgroundColor),
      relleno: { fondo: de(relleno).backgroundColor, radio: parseFloat(de(relleno).borderTopLeftRadius), alto: relleno.getBoundingClientRect().height, lee: contraste(de(relleno).color, de(relleno).backgroundColor) },
      contorno: { fondo: de(contorno).backgroundColor, raya: parseFloat(de(contorno).borderTopWidth), radio: parseFloat(de(contorno).borderTopLeftRadius), alto: contorno.getBoundingClientRect().height },
      primario: `rgb(${getComputedStyle(document.documentElement).getPropertyValue('--c-primario').trim().split(/\s+/).join(', ')})`,
      activos: menu.filter((b) => b.getAttribute('aria-current') === 'page').map((b) => b.textContent.trim()),
      activo: (() => { const b = menu.find((x) => x.getAttribute('aria-current') === 'page'); return b ? { fondo: de(b).backgroundColor, radio: parseFloat(de(b).borderTopLeftRadius), alto: b.getBoundingClientRect().height, lee: contraste(de(b).color, de(b).backgroundColor) } : null; })(),
      otro: de(menu.find((b) => b.textContent.trim() === 'Proyectos')).backgroundColor,
      vidrio: de(document.querySelector('main .bg-white')).backdropFilter,
    };
  });
  assert.ok(m.fondo > 0.85, `el fondo es claro (luminancia ${m.fondo.toFixed(2)})`);
  assert.ok(m.letra >= 7, `la letra se lee sobre el fondo (contraste ${m.letra.toFixed(1)}, mínimo 7)`);
  assert.equal(m.relleno.fondo, m.primario, 'el botón relleno va en el color primario');
  assert.ok(m.relleno.radio >= m.relleno.alto / 2, `el botón relleno es una píldora (radio ${m.relleno.radio}, alto ${m.relleno.alto})`);
  assert.ok(m.relleno.alto >= 40, `el botón relleno mide al menos 40 de alto (${m.relleno.alto})`);
  assert.ok(m.relleno.lee >= 4.5, `la letra del botón relleno se lee (contraste ${m.relleno.lee.toFixed(1)})`);
  assert.match(m.contorno.fondo, /rgba\(0, 0, 0, 0\)|transparent/, 'el botón de contorno no lleva relleno');
  assert.ok(m.contorno.raya >= 1, 'el botón de contorno lleva su raya');
  assert.ok(m.contorno.radio >= m.contorno.alto / 2, 'el botón de contorno también es una píldora');
  assert.deepEqual(m.activos, ['Movimientos'], 'el menú marca la pantalla en la que estás, y sólo ésa');
  assert.ok(m.activo.radio >= m.activo.alto / 2, 'lo escogido en el menú es una píldora');
  assert.notEqual(m.activo.fondo, m.otro, 'lo escogido se distingue de lo demás');
  assert.ok(m.activo.lee >= 4.5, `lo escogido en el menú se lee (contraste ${m.activo.lee.toFixed(1)})`);
  assert.equal(m.vidrio, 'none', 'las tarjetas ya no son de vidrio: superficie lisa');

  /* El contrario, medido: en otra pantalla, «Movimientos» deja de estar
   * marcado y el marcado es el de esa pantalla. */
  await pag.goto(`${URL}/cuentas`, { waitUntil: 'load' });
  await pag.waitForTimeout(1500);
  const activos = await pag.evaluate(() => [...document.querySelectorAll('aside button[aria-current="page"]')].map((b) => b.textContent.trim()));
  assert.deepEqual(activos, ['Cuentas'], 'al cambiar de pantalla cambia lo marcado');

  assert.deepEqual(errores, [], 'cero errores de JavaScript');
  await ctx.close();
});

test('un código equivocado NO entra', async () => {
  const { ctx, pag } = await pestana();
  await pedirCodigoConPaciencia(pag, CORREO);
  await pag.getByPlaceholder('código de 6 dígitos').fill('000000');
  await pag.getByRole('button', { name: 'Continuar' }).click();
  await pag.waitForTimeout(3000);
  assert.ok(pag.url().includes('/login'), 'sigue en el login');
  assert.ok(/c[oó]digo/i.test(await texto(pag)), 'y dice algo del código');
  await ctx.close();
});
