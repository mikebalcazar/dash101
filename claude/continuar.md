> **16-dic-2026 · «Copiar» de una cuenta bancaria copia beneficiario, banco y CLABE.** Mike: «en la parte de los datos de la cuenta de un proveedor, cuando le das copiar, quiero que copie el nombre de beneficiario, el banco y el número de cuenta/clabe». `textoDeCuentaBancaria` en `lib/ordenes.ts` arma tres renglones —`Beneficiario:`, `Banco:`, `CLABE:` (en dígitos pelones, para que al pegarla en el banco no estorben los espacios)— saltándose el que falte. Lo usan los dos lugares con «Copiar»: «Para pagarle» y «Para reembolsarle» del detalle de la orden (antes copiaban sólo la CLABE), y ahora también la sección «Cuentas bancarias» de la ficha del proveedor, que estrena su botón «Copiar» (`data-copiar-cuenta`, con «Copiada» y un aviso si el navegador no deja). Medido contra staging: navegador «21-nov: el proveedor…» ahora revisa que «Copiar» ponga en el portapapeles los tres datos con la CLABE sin espacios; siguen verdes «la orden a un proveedor… con «Copiar»» y el reembolso; tsc limpio.

> **11-dic-2026 · Estado de cuenta con liga rastreable, Fase 1 (API 0.118.0).** Mike: «quiero poder tener la opción de enviar estado de cuenta con link (…) de ese momento en esa fecha. Y que ese link tenga todos los rastreos posibles», con botones «no pedir nada, sólo contar aperturas», y «Quiero un reporte de quién y cuándo abre el link y también quiero saber cuando descargan el PDF (…) Y en dash hay una lista de todos los links enviados de estado de cuenta abajo del proyecto y cuando doy click sobre uno (…) me abre la lista de log de ese link y ese pdf». **Liga pública** `app/v/[token]/page.tsx` (layout propio, SIN sesión, con `documento.css`): pinta lo congelado con los mismos `Portada`/`HojaDeProyecto` de /imprimir; para eso `lib/estado-proyecto.ts` y `lib/estado-cuenta.ts` separan la lectura de la conversión (`estadoDesdeApi`, `cuentaDesdeApi`). Encabezado «Estado de cuenta al …», botón «Imprimir / Guardar PDF», aviso «Documento con seguimiento» y «Ver el estado al día» (peek101); al pie del papel impreso, la liga con `?d=pdf`. Eventos: `vista` a los 2 s visibles, `imprimio` en `beforeprint`, `tiempo` al ocultarse (sendBeacon). Revocada: «Esta liga ya no está disponible…». `pide_identidad` está apagado; si se prende, pide nombre sólo al dispositivo nuevo de una liga ya vista. **En dash** (`components/envios.tsx`, `lib/envios.ts`): «Enviar con link» junto a «PDF para mandar» (proyecto y cliente) y en el PDF mismo; abajo del proyecto (antes de Fusionar) y en el estado de cuenta del cliente, «Estados de cuenta enviados con link»: a quién, cuándo, «N vistas · N dispositivos · N PDF», ciudades; al picar, la bitácora en palabras (Abrió la liga / desde el PDF guardado / Imprimió o guardó el PDF / La tuvo a la vista N / se pidió sin abrirse = antivirus), con Dispositivo 1, 2… y ciudad, más Copiar liga y Revocar (dos clics). **Proxy** (`worker/index.ts`, `conVisitante`): en `/s101/publico/*` pasa IP y ciudad de Cloudflare en `X-Visitante-*` y borra lo que mande el navegador con esos nombres. Lo que no se puede: saber cuándo abren el PDF ya guardado. Medido en local contra API local 0.118.0: navegador «11-dic: el estado de cuenta se manda con liga…» (crea desde el estado de cuenta, la abre alguien sin sesión desde iPhone y otra computadora, imprime, se le mete un pago y la liga sigue en $200,000, abajo del proyecto «3 vistas · 2 dispositivos · 1 PDF», bitácora con iPhone y Dispositivo 2, revocar y ya no abre); pasan 390×844, 19-nov PDF, 1-oct cliente; worker.spec +2.

> **8-dic-2026 · Los proyectos se leían hasta 500.** Publicar de #203 (conciliación en el teléfono) se detuvo en 4 pruebas que no tocan la conciliación: el proyecto que la prueba acababa de crear no salía en las listas. La demo de staging llegó a 506 proyectos y `listProyectos` usaba `listar` (la primera página, 500). Ahora `listProyectos`, `listClientes` y los nombres de los movimientos (`nombresDe`: proyectos, ítems y clientes) usan `listarCompleto`, que pide todo cuando hay más. Sin esto, una empresa con más de 500 proyectos dejaría de ver los nuevos. Medido contra staging (dash local con `API_ORIGEN` de staging, org demo): sin el arreglo fallan 3 de 3 («20-nov: un proyecto activo…», «21-nov: el proveedor…», «falta facturar»); con él pasan 7 de 7 (esas tres, «19-nov: el estado de cuenta para mandar…», entrar, conciliar y 390×844).

> **8-dic-2026 · Conciliación en el teléfono.** Mike, con captura del iPhone: «En el teléfono no se despliega bien. No se ve el campo del número a conciliar y los montos abajo se salen de sus recuadros». La tabla del corte era más ancha que la pantalla (el campo de lo real y la diferencia quedaban fuera, cortados por el `overflow-hidden`). Ahora, abajo de `sm`, cada cuenta es un bloque: nombre y tipo; «Registrado» y la diferencia en un renglón; el campo de lo real a todo lo ancho. En escritorio sigue la tabla. Los roles `table/row/cell` van explícitos porque al cambiar el `display` algunos navegadores los pierden (las pruebas buscan la cuenta por su renglón). Los tres recuadros de «Se escapó…» se apilan en el teléfono con la etiqueta a la izquierda y el monto a la derecha. De paso, la prueba buscaba el renglón de una cuenta por su nombre en cualquier parte y «Efectivo» caía en «Caja chica» (su tipo dice «Caja / Efectivo»): ahora busca desde el principio del renglón. Medido en local: «a 390×844…» ahora revisa que el campo de lo real quepa en la pantalla y que ningún monto se salga de su recuadro; pasan entrar, conciliar y 390×844.

> **8-dic-2026 · Ligar facturas: se pregunta cuando el pago es el subtotal, y el monto de un pago con una factura se corrige aquí (API 0.117.0).** Mike: «revisa todos los lugares de donde se pueden ligar facturas (…) algunas veces depende de en qué ventana lo ingrese, los considera con IVA y a veces sin IVA (…) uno era de 75k más IVA y lo tomó como 75k ya con IVA incluido», y «No me deja editar este movimiento. Hoy está como 30,000 y en realidad deben ser $34,800 (…) Me pide que lo desligue, pero no aparece ligado a ninguna factura». Los lugares que ligan: detalle de la factura y «Por ligar» (`Candidatos` en `components/fiscal/factura.tsx`), el panel del pago en el estado de cuenta (`components/pago-y-facturas.tsx`), el formulario del movimiento (factura sugerida) y «Falta la factura» y el formulario con factura nueva (éstas la crean con total = monto, no pueden caer en el hueco). **Nuevo:** `components/ligar-factura.tsx` (`useLigarFactura`): todas las ligas de una factura que ya existe pasan por ahí; si la API contesta `parece_sin_iva`, sale «¿De cuánto fue el pago?» con «Fue de $87,000.00 con IVA · corrige el monto» / «Fue un abono de $75,000.00» / «Cancelar, no ligar» (Mike, con botones: «Preguntar al ligar»). **Formulario:** con UNA factura ligada el monto ya se puede cambiar (hasta el total de la factura; la API mueve liga e IVA) y dice a qué factura está ligado (`data-factura-del-pago`); con varias dice cuáles y que se quite la que sobre desde el estado de cuenta (`data-monto-fijo`). `updateMovimiento` ya no bloquea el monto de un facturado: lo cuida la API y aquí se traducen `monto_pasa_la_factura`, `monto_con_varias_facturas` y `desglose_no_cuadra`. Medido en local contra una API local 0.117.0: navegador +2 («8-dic: un pago por el subtotal…», «8-dic: el monto de un pago con una factura…») y pasan entrar, corregir un movimiento (2), bill101 en Fiscal, falta facturar y el archivo de la factura; «el estado de cuenta del proyecto…» liga bien y en local sólo falla la descarga del Excel (la de siempre con `next start`). En producción, el de Mondelez ($75,000 → $87,000) y el de HOLCIM ($30,000 → $34,800) se corrigieron por la carga interna.

> **8-dic-2026 · Compras con columnas de # de orden y concepto.** Mike: «Agrega una columna de concepto y de # de orden (es el que sale con el mouseover) y puedes hacer un poco más a la orilla el monto para que sí quepan esas 2 columnas». En `FilasBuzon` (escritorio): Monto (6rem, más pegado a la orilla) · ícono · # Orden (`data-folio`) · Proveedor · Concepto (`data-concepto`, se corta y sale completo al pasar el cursor) · Proyecto · Fecha OC. En el teléfono sigue como estaba (monto · ícono · proveedor/proyecto · fecha). Medido en local: «20-nov: en Compras…» ahora revisa folio y concepto de cada renglón; con entrar y el reembolso, 3 de 3.

> **8-dic-2026 · pegar el comprobante con Ctrl+V en cualquier lado de la pantalla.** Mike, pagando un reembolso: «Cuando estoy en esta ventana, no me deja pegar la imagen nada más y que se adjunte. Antes sí podía». `SoltarArchivo` sólo escuchaba el pegado con el área enfocada, y picarle al área abre el selector, así que con el ratón nunca quedaba enfocada. Ahora escucha `paste` en el documento mientras está montado y toma sólo un ARCHIVO del portapapeles (el texto sigue yendo a su campo); hay uno por pantalla (pagar orden, pedir orden, movimiento). Medido: la prueba «pedir un reembolso…» pega una imagen sobre la página antes de pagar; con el componente anterior falla (no aparece «transferencia.png») y con éste pasa; también pasan entrar y «pedir una compra desde el celular».

> **7-dic-2026 · (corrección de #198) la marca del saldo espera a los saldos.** Publicar se detuvo en «21-nov: el proveedor…»: el renglón de la lista ya existía con «—» antes de que llegara `/proveedores/saldos`, y la prueba leyó eso. `data-saldo-proveedor` ahora sólo se pone cuando hay saldo (como en las tarjetas de antes). Reproducido en local retrasando `saldos` 3 s: antes leía «—», ahora espera y lee «$114,842»; navegador 2 de 2.

> **7-dic-2026 · Proveedores en lista y con cuentas bancarias; Compras en un renglón, con filtros y las pagadas plegadas.** Mike: «Aquí necesito que sea una vista de lista, no por bloques. Y dentro, no encuentro la opción para agregar la cuenta bancaria del proveedor. Quiero poder editarla/agregarla/borrarla» y, de Compras: «Sobre un renglón dame: Monto - ícono de rembolso o pago - proveedor - proyecto - fecha de la OC. Las ya pagadas colápsalas abajo (…) Y quiero poder filtrar por proveedor, proyecto y por quién generó la OC de lo que está pendiente». **Proveedores** (`app/(app)/proveedores/page.tsx`): una tabla (`data-lista-proveedores`) con Proveedor · Proyectos · Acordado · Pagado · Saldo por pagar (en el teléfono sólo nombre y saldo); el saldo en cero va en gris. **Cuentas bancarias** (`components/proveedor-cuentas.tsx`, en la ficha arriba del estado): agregar, editar y borrar (dos clics) filas de `proveedor_cuentas` por el CRUD genérico; la API ya existía (0023) y revisa la CLABE; aquí se manda sin espacios ni guiones y se enseña en 3-3-11-1. **Compras** (`FilasBuzon` en `components/ordenes-ui.tsx`, que también pinta el buzón y el inicio): monto · ícono (carrito o recibo, `data-tipo`) · a quién se le paga · proyecto · fecha de la OC (`creado_at`, «7 dic 26»); el folio y el concepto quedan en el `title` y en el detalle; la vencida sigue teñida. En el teléfono proveedor y proyecto comparten celda. Tres filtros sobre lo pendiente (`data-filtros-por-pagar`: proveedor = `aQuien`, proyecto, quién la pidió) que cambian la cuenta y el total. «Pagadas» es un `<details>` cerrado (también en la vista de quien sólo pide). Ya no salen en el renglón «Urgente», «sin factura» ni el estado. Medido en local contra una API local (demo sembrada con `scripts/sembrar-demo.mjs`): `tsc` limpio y 6 de 6 del navegador (entrar, compra desde el celular, orden con CLABE, reembolso, 20-nov Compras + renglón de una línea + filtro, 21-nov proveedor + cuenta bancaria alta/edición/baja); las pruebas que buscaban el folio en el renglón ahora buscan `data-orden`.

> **21-nov-2026 · Proveedores como clientes y proyectos (API 0.116.0).** Mike: «en la sección de proveedores, necesito que sea similar a la de proyectos, donde cada proveedor tiene un proyecto y conceptos que se le van a pagar y los pagos que se le van haciendo. Los conceptos que se le van a pagar son los que suman a compromisos por pagar o gastos programados, y los pagos que se le hacen son los movimientos que se marcan como pagos a proveedor (…) los conceptos son cuentas por pagar en vez de conceptos por cobrar». Las cuentas por pagar son las `partidas` de siempre; los pagos, los egresos con `contraparte_tipo='proveedor'` o ligados a una partida suya. La API da `GET /orgs/:o/proveedores/saldos` y `GET /orgs/:o/proveedores/:id/estado-de-cuenta` (sólo miembros que ven costos). **Lista** (`app/(app)/proveedores/page.tsx`): tarjetas como las de proyectos, con «Saldo por pagar» grande (`data-saldo-proveedor`), acordado, pagado con barra y cuántas obras; ordenadas por lo que se debe; si la API niega los saldos, sale la lista sin ellos. **Ficha** (`[id]/page.tsx` + `components/proveedor-estado.tsx`): saldo por pagar grande (`data-saldo-por-pagar`), «Cuenta por pagar» (escoge obra, concepto y monto; sin fecha: `fecha_esperada` la calcula la API) y «Registrar pago» (`/movimientos/nuevo?tipo=egreso&contraparte=…&proyecto=…&volver=/proveedores/…`); un bloque por obra con sus cuentas por pagar y sus pagos; «Pagos sin proyecto» aparte; los datos del proveedor se editan sólo con «Editar datos». Quitar una cuenta pide confirmación (primer clic pregunta). `lib/proveedor-cuenta.ts` convierte centavos a pesos. `form-movimiento` acepta `?contraparte=` y regresa a `/proveedores/<id>`. Medido: `tsc` limpio; en local contra una API local con datos inventados, 18 de 18 (lista, ficha, agregar, quitar, liga de pago, proveedor ya escogido, 390 px sin barrido, cero errores); navegador +1 «21-nov: el proveedor como el proyecto…».

> **20-nov-2026 · Activo sale en la lista; el cobro se registra desde el proyecto.** Mike: «Cuando creo un proyecto nuevo en dash ACTIVO, no aparece (…) necesito que sí aparezca cuando lo marque como activo. O que cuando haya un primer movimiento se marque como activo. Así todos los que están sin movimientos ahorita (ingresos) márcalos como no activos. Y ya puedo hacer el primer movimiento de un proyecto nuevo desde la misma ventana de proyecto», «También así puedo agregar ya los conceptos a cobrar». `abierta()`: activo sale aunque no tenga conceptos (se va sólo con precio y saldo cero); planeando y cerrado no salen; los demás, como antes. Inicio no cuenta planeando. «Ya existe» enseña los sin conceptos y los planeando. En el proyecto, «Registrar cobro» abre `/movimientos/nuevo?tipo=ingreso&proyecto=…&volver=/proyectos/…` y al guardar regresa al proyecto (sólo rutas `/proyectos/<id>`). La API (0.115.0) activa un planeando con su primer cobro.

> **20-nov-2026 · El saldo por cobrar es la cifra grande.** Mike: «En los recuadros del proyecto necesito que se vea el saldo pendiente de cobrar en grande» (con la tarjeta de HOLCIM de ejemplo), «En la pantalla inicial necesito que el número grande sea el SALDO GENERAL por cobrar de todos los proyectos. Y lo mismo sucede en la pantalla de cada proyecto». Inicio: el número grande es la suma del saldo por cobrar (precio − cobrado sin IVA) de los proyectos abiertos con precio (`data-saldo-general`); el capital líquido pasa a la tarjeta donde estaba «Cuentas por cobrar». Recuadros de proyectos: «Saldo por cobrar» grande arriba a la derecha (`data-saldo-proyecto`), una columna en el teléfono. Proyecto: el número grande es su saldo por cobrar (`data-saldo-por-cobrar`) y el capital disponible queda abajo, chico. El «por cobrar» del capital total también se lee sin IVA.

> **20-nov-2026 · de qué proyecto es una compra o un reembolso (API 0.113.0).** Mike, pidiendo un reembolso en supply101: «no hay un lugar donde diga de qué proyecto es (…) sería bueno meter en reembolsos también lo del proyecto». **El campo ya existía y el proyecto se guardaba** (el formulario es el mismo para compras y reembolsos); lo que pasaba: (1) en supply101 iba hasta abajo, después del proveedor y de la tarjeta de la cuenta bancaria, fuera de la primera pantalla del teléfono y con «Gasto general» ya escogido; (2) una vez pedida, ninguna pantalla decía el proyecto. Ahora: en `supply101/publico/index.html` el campo va pegado a «qué compraste» (a 534 px de 844); «mis compras» y el detalle de supply101 lo dicen; y en dash101 lo dicen los renglones de Compras, el inicio y el detalle (`DeProyecto` en `components/ordenes-ui.tsx`, con liga al proyecto en el detalle). Sin proyecto dice «Gasto general»; con proyecto y sin nombre (API vieja) no dice nada, para no mentir. **De paso, un defecto que ya estaba:** un pedido nuevo en supply101 heredaba el proyecto y el proveedor del pedido anterior si no se recargaba la página; lo cachó `supply101/pruebas/el-proyecto-se-ve.mjs` y ya empieza limpio. Medido: esa prueba (21 comprobaciones, 390 × 844) y las otras siete de supply101; `tsc` limpio; y en navegador contra staging «20-nov: en Compras cada orden dice de qué proyecto es…».

> **20-nov-2026 · patron101 entró a «Préstamos».** Mike: «cuando termines, hay que meter patron101 a dash también. Igual que bill101». Lo de QUIEN DIRIGE se rehízo aquí (React, con las piezas de Fiscal): las fichas son Inicio · Rondas · Préstamos · Inversionistas · Ajustes (`app/(app)/inversion/layout.tsx`). «Inicio» es la pantalla que ya había (confirmar depósitos, pagar, deshacer) con el resumen de patron101 encima: capital que se debe, interés por pagar, «Te toca» y rondas abiertas. Nuevo: `lib/patron.ts` (cliente en centavos y puntos base, `inv()`, `condDe`/`leerCond`), `lib/pagare.ts` (el pagaré en PDF, con `public/vendor/jspdf.js` que sólo se baja al pedirlo), `components/patron/{piezas,ronda-form,persona}.tsx`. La API no cambió: `dash101` ya era de las apps que administran `/orgs/:o/inversion/*`. **Lo de QUIEN PRESTA no vive aquí**: esa gente no es de la empresa y sigue entrando por patron.suite101.app. **El corte (20-nov, Mike con botones: «Mandarlo a dash101»):** quien dirige y abre patron.suite101.app llega aquí, a la pantalla de su liga (`#/ronda/ID` → `/inversion/rondas/ID`; investor101 0.3.0 #8, que lo manda por su `/a-dash`). Si una ruta de `/inversion` cambia de nombre aquí, cambia también `I101.rutaEnDash` allá. El flujo proyectado ya manda a `/inversion/rondas/:id`, no a patron101. Medido: `tsc` limpio; `pruebas/patron.spec.ts` (21); de punta a punta contra una API LOCAL con base propia —alta y lista pegada, ronda con la tabla de la API, abrir y avisar, capturar, aceptar y rechazar ofertas, pagaré, cambiar condiciones, depósito recibido, editar la tabla, papeles, notas, préstamo directo y cancelarlo, cerrar/reabrir/cancelar la ronda, ficha, ajustes y 10 rutas a 390 px— 59 de 59, sin tocar staging; y en `navegador.spec.mjs` la prueba «20-nov: patron101 vive en «Préstamos»…», que en la demo no deja nada. De paso: el aviso que flota y el diálogo de Fiscal al estilo de Material 3, y los encabezados de tabla sin mayúsculas.

> **20-nov-2026 · el tema es Material Design 3, en claro.** Mike: «Rediseña el look and feel de la interfaz de dash101 con la info de estos 2 links» (dos artículos de Material 3 en Flutter: tema por color semilla y botones redondeados); con botones escogió el fondo «Claro». La semilla es el azul de la marca (#0080C1) y de ella sale todo, calculado con material-color-utilities: primario #006194, contenedor #cce5ff, fondo #f7f9ff, tarjetas en blanco, contorno #72787e / #c2c7ce, y «entra» y «sale» armonizados. **Casi todo vive en dos archivos**: `app/globals.css` (los tonos, botones en píldora —relleno, de contorno y de texto—, campos de contorno con foco primario, la escala de letra sin mayúsculas, elevación) y `tailwind.config.ts` (`bg-ink`/`border-ink` son el primario y `text-cream` lo que va encima; radios 12/16/28). Los nombres de los tonos no cambiaron: qué papel de Material hace cada uno está escrito en `globals.css`. Fuera el degradado y el vidrio (`backdrop-filter`). El marco ya no flota: la app ocupa la ventana, con el cajón de navegación fijo a la izquierda (riel de íconos en el teléfono) y lo escogido en píldora (`aria-current="page"`). Logos en su versión para fondo claro; el aviso de versión nueva es un «snackbar». Los PDF editoriales (`app/(documento)`) no se tocaron. Medido en local contra staging: `tsc` limpio, 345 de vitest, y navegador 25 de 26 más la prueba nueva «20-nov: el tema es Material Design 3…» (mide lo pintado: fondo claro, píldora primaria, contorno sin relleno, menú que marca sólo dónde estás, tarjetas sin vidrio); la que no pasa en local es la descarga del Excel del estado de cuenta, que por `next start` navega sin `X-App` (en el Worker sí baja; no la toca este cambio). Cero barrido a 390 × 844.

> **20-nov-2026 · bill101 entró a «Fiscal».** Mike, 19-nov: «vamos a fusionar bill101 con dash101. bill101 va a entrar en el menú "Fiscal" de dash101». Las diez pantallas de bill101 se rehicieron aquí (React, con el aspecto de dash): `app/(app)/fiscal/{page (Inicio), facturas, facturas/[id], ligar, impuestos, estado, nueva, prefacturas, emisiones, sat, ajustes}` y `layout.tsx` con las fichas; «Falta la factura» (`pendientes`) es la de dash de siempre, y «Lo facturado contra lo real» quedó en Inicio. `lib/bill.ts` habla con la API EN CENTAVOS y trae los errores en palabras (a diferencia de `lib/fiscal.ts`, que convierte a pesos); `components/fiscal/*` son las piezas; el catálogo del SAT vive en `public/datos/*.json` (lo arma `bill101/scripts/catalogo-sat.mjs`). La API no cambió: dash101 ya podía llamar todo `/fiscal/*`. `/fiscal/cfdi` redirige a `/fiscal/facturas`. La vista previa del PDF es `/imprimir/factura-previa`. Las pruebas NO timbran ni tocan Facturama, FIEL o SAT. **Falta el corte:** qué pasa con bill.suite101.app (lo decide Mike), directorio y encargos de master101/workshop101.

> **20-nov-2026 · «Buscar factura» en el formulario del movimiento.** Mike: «agregar la opción de buscar factura y que revise en los CFDIs si alguno coincide o está cerca y los sugiera». En «Ya se expidió» hay un botón que llama `GET /fiscal/facturas-sugeridas` (API 0.112.0) con monto, fecha, cliente y proyecto; enseña hasta 10 (Coincide / Coincide sin IVA / Cerca / Del cliente). Al escoger una llena UUID, RFC, fecha e IVA, y al guardar se LIGA esa factura (no se crea otra con el mismo folio).

> **19-nov-2026 · el PDF sin IVA cobrado ni pagos sin proyecto.** Mike: «También borra el IVA cobrado del PDF» y «Quita ese concepto» (el renglón «Menos pagos recibidos que aún no se aplican a un proyecto»). La portada lleva Contratado y Pagado; el saldo por cobrar es la suma de las obras. Las hojas de cada proyecto siguen con su columna de IVA por pago.

> **19-nov-2026 · el PDF general sólo con saldo por cobrar.** Mike: «solo debe incluir obras en proceso donde haya aún saldo por cobrar». `porCobrar()` en `lib/estado-cuenta.ts` (con precio, no «cerrado», saldo > 0) decide qué va en `/imprimir/cliente/[id]`; una obra pagada de más ya no entra. La lista de proyectos sigue con `abierta()`.

> **19-nov-2026 · estado de cuenta para mandar, con la imagen de taller101, y las obras cerradas fuera.** Mike: «todas las obras cerradas (saldo 0 pendiente) hay que ocultarlas ya, y necesito poder imprimir en PDF el estado de cuenta del cliente (…) en la portada el saldo de cada proyecto y el total y después el desglose de cada proyecto y sus pagos. Cada proyecto empieza en hoja nueva. Importantísimo, que sea un documento formal con un excelente diseño (…) con la imagen de taller101. También poder imprimir el estado de cuenta de proyecto por proyecto». Rutas nuevas sin menú: `/imprimir/cliente/[id]` y `/imprimir/proyecto/[id]` (grupo `app/(documento)`, estilos en `documento.css`, componentes en `components/documento/estado-editorial.tsx`). A4: portada a sangre con banda azul #0080C1, logo de taller101 (de `descargas/venta/taller101/marca/marca.py`, en `public/marca/taller101-*.svg`), saldo por cobrar grande, tabla de saldo por proyecto con avance (5 en la portada, 4 si hay pagos por aplicar; el resto en una hoja de continuación); cada proyecto en hoja nueva con número grande, indicadores, aviso de facturas por completar, conceptos por cotización y sección, pagos con factura y cierre. Sansation/Raleway/Fira. `abierta()` en `lib/estado-cuenta.ts`: con precio, no «cerrado» y saldo ≠ 0; la lista de proyectos y el documento del cliente sólo enseñan ésas (el documento tiene «Incluir obras cerradas»). Los botones de PDF del cliente y del proyecto llevan al documento nuevo. navegador +1.

> **19-nov-2026 · proyectos: se esconden los que no tienen conceptos, y «Crear proyecto» pregunta si ya existe.** Mike: «oculta de la pantalla de proyectos en dash todos los proyectos que aún no tienen conceptos de cobro. Cuando ponga en crear nuevo proyecto, pregunta si es nuevo o es alguno de los que ya están en la base de datos (que ya hayan sido creados en quell o en quote)». La lista sólo enseña los que tienen conceptos y dice cuántos esconde; «Crear proyecto» pregunta primero: «Es un proyecto nuevo» abre el formulario de siempre; «Ya existe» enseña, con buscador, los proyectos sin conceptos (liga a su página para cargarlos) y las obras de quell101 sin proyecto («Darle proyecto» llena el formulario). navegador +1; las dos pruebas de «nuevo proyecto» eligen «Es un proyecto nuevo».

# Continuar — dash101

Estado al **2026-09-12 16:40 UTC**. Lo escribe la sesión de Claude Code «jr»
(sesión de respaldo, tarea T3 de `jr-programmer-arranque.md`), que ejecuta el
arranque de `claude/arranque-coordinador.md`. **La fase 0 (medir) está hecha**;
lo que sigue es la fase 1. Todo lo de abajo se leyó de `main` = `0743541`.

Regla: lo que dice **medido** se abrió y se leyó; lo que dice **no verificado**
no se pudo medir desde aquí y se dice cómo se mide.

---

# 18-nov-2026 · el estado de cuenta del proyecto sin IVA, y ligar pagos con facturas (API 0.107.0)

**Medido aquí: contra staging en `next dev`, un pago de $11,600 sin factura se
abre, propone «Ligar $11,600.00», queda con $1,600 de IVA, y el papel dice
pagado $20,000 sin IVA, IVA $1,600 aparte y saldo $10,000; la tarjeta del
proyecto, 67 %. Cero errores de JavaScript. `tsc` limpio.**

Mike, por recado de dash101 (muro 2026-11-18-2130): «En los estados de cuenta
de los proyectos, siempre haz las cuentas sin IVA y desglosa por aparte el IVA
que se haya pagado o cobrado.» Y el mismo día: «NECESITO PODER LIGAR LOS PAGOS
CARGADOS NUEVOS CON LAS FACTURAS EXISTENTES. Así poder ver la factura o el
movimiento en detalle si doy clic sobre él.»

- Estado de cuenta del proyecto: precio, pagado y saldo SIN IVA; el IVA
  cobrado aparte. Columnas de los pagos: factura, sin IVA, IVA.
- Cada pago se pica (o Enter) y abre `components/pago-y-facturas.tsx`: su
  dinero (sin IVA, IVA, banco), «Abrir el movimiento», sus facturas (XML,
  quitar la liga) y las que se le pueden ligar, primero las del cliente.
- Tarjeta «Ingreso del cliente» y lista de proyectos: cobrado SIN IVA contra
  el precio (era cobrado con IVA entre precio sin IVA: HOLCIM decía 80 % y
  eran 70 %). «Egreso»: pagado sin IVA e IVA pagado aparte. El capital
  disponible sigue siendo lo del banco.
- Estado de cuenta del cliente: sin IVA, IVA cobrado aparte.
- «Editar el proyecto» ya no tiene «Más IVA / IVA incluido»: el precio va
  sin IVA siempre.
- Sin tocar: el flujo, el plan de pagos y el inicio siguen restando lo del
  banco del precio (son dinero que entra, con IVA). Si se quiere distinto, es
  decisión de Mike.

---

# 18-nov-2026 · la hoja del presupuesto (API 0.106.0)

**Medido aquí: contra staging en `next dev`, escribir, Enter, pegar tres
renglones como los copia Sheets, guardar ($78,000 en la API) y guardar como
plantilla; cero errores de JavaScript. `pruebas/hoja.spec.ts` (nueva, sin
red) 15/15. `tsc` limpio.**

Mike preguntó si el presupuesto podía importarse de un Sheets o editarse en
una hoja dentro de dash, y escogió con botones «Hoja dentro de dash».

- `components/conceptos-de-cobro.tsx` es ahora la hoja: concepto, cantidad,
  precio unitario e importe; Tab, Enter (Mayús+Enter sube) y flechas; un
  renglón en blanco siempre al final; pegar un rango de Sheets o Excel en
  cualquier celda (las columnas de más se ignoran). Los cambios se ven al
  momento y se guardan de un jalón con «Guardar la hoja» (PUT
  /proyectos/:id/conceptos, todo o nada); «Descartar» regresa a lo
  guardado; irse con cambios lo pregunta el navegador.
- Los importados de quote101 dicen de qué cotización vienen en su renglón y
  se editan como los demás. «Importar de quote» se apaga mientras hay
  cambios sin guardar.
- «Plantillas»: guardar la hoja como plantilla, usar una (se agrega al final
  y hay que guardar) y borrarla. Tabla `plantillas_presupuesto`.
- Lo que se lee de lo pegado y lo que se manda vive en `lib/hoja.ts`.
- Ojo, tema: `focus:bg-white` NO lo cubre globals.css (el vidrio oscuro);
  la celda se ponía blanca con letra clara. Se usa `focus:bg-white/10`.
- De paso: «renglónes» (con acento) en la lista de cotizaciones; ya dice
  «renglones».

---

# 18-nov-2026 · el proyecto sólo lleva sus conceptos: fuera la lista de ítems y el bloque de quell101

Mike, con la pantalla de HOLCIM enfrente: «Mueve la liga al nombre del
proyecto y quita esa sección. Y ya quita la sección de los elementos de obra
que lee de quell. Ya no vamos a importar de quell en tiempo real, o sea no se
sincronizan. Sólo existirán los conceptos que se importen desde quote
(autorizados desde allá o importados desde dash) y los que se agreguen
manualmente en la tabla de dash.»

- La liga a la obra es un ↗ junto al nombre (`LigaDeLaObra`, en
  `components/obra-del-proyecto.tsx`). Sin obra, no se pinta.
- Fuera el bloque «Obra en quell101» (ligar, quitar la liga, juntar las
  piezas del plano con los ítems) y «Ítems del proyecto» con su «Editar la
  lista»: `components/items-del-proyecto.tsx` y `juntar-items-obra.tsx` se
  borraron. Ligar una obra se hace ahora desde quell101.
- «Editar el proyecto» ya no manda `items`: `updateProyecto` sin `items` no
  los toca (lo mide la prueba de navegador). Los ítems siguen en la API; sólo
  dash deja de enseñarlos.
- Navegador: la prueba del proyecto mide que no haya lista ni bloque y que
  guardar no toque los ítems; salen las cuatro que medían pantallas que ya no
  existen (cantidad × precio de línea, avance de la obra en la lista, agrupar
  renglones, partidas en pestañas).
# 18-nov-2026 · Netlify, fuera: los sitios se borraron y sus archivos se van

**Medido aquí: la API de Netlify contestó 204 a los seis borrados y la lista
quedó en un solo sitio, `bosque-bravo` (no es de la suite, se habla aparte).**

Mike, 18-nov: «Necesitamos desocupar netlify al 100%», y con botones «Borrar
los 6». Se borraron `conta-master`, `cuenta-taller101`, `cotizador-t101`,
`shiny-mousse-a355f8`, `supervisor-t101` y `t101draw` con un token que Mike
puso en los secretos del entorno (él lo revoca). Ninguno tenía dominio propio.

Con los sitios fuera, en este repo se quitan `netlify.toml`,
`netlify-publica/`, `portal/`, `scripts/redirects.mjs` (y su paso en
`npm run build`), `.github/workflows/verificar-publicado.yml` —que pedía
justo esto el día que los sitios no existieran— y las dos secciones de
`pruebas/corte.spec.ts` que leían esos archivos. La del valor por omisión de
la fuente se queda.

---

# 18-nov-2026 · el precio del proyecto, aparte de los ítems: conceptos de cobro, por pagar a contratistas y estados de cuenta (API 0.105.0)

**Medido aquí: batería contra staging en verde, 38 archivos más
`pruebas/conceptos.spec.ts` (nueva). `tsc` limpio.**

Mike, 18-nov: «Vamos a separar la contabilidad. Ya no va a ir ligada a los
ítems. Los precios de los proyectos se harán por aparte.» Con botones:
conceptos de cobro con opción a importar de las cotizaciones de quote, un
concepto por renglón con cada cotización como su grupo, y todos los precios a
cero de una vez (la API los respaldó en `precios_anteriores`).

- **Precio del proyecto** (`components/conceptos-de-cobro.tsx`, en la página
  del proyecto): conceptos escritos a mano y «Importar de quote», con «Volver a
  importar». Sin conceptos dice «Precio por cargar» y «Antes decía $X».
- **Por pagar** (`/pagos-pendientes`, en el menú) y la columna «Pendiente» en
  Compromisos con proveedores: lo acordado menos lo pagado, sólo lo que falta.
- **Estados de cuenta**: el del proyecto pinta los conceptos agrupados por
  cotización; el del cliente trae lo cotizado de cada proyecto, sus pagos y el
  saldo contra el total con IVA. Sin precio, no hay saldo.
- Ya no se exige monto en los ítems, y se quitó el aviso «≠ precio venta».
- `lib/conceptos.ts`: conceptos, importar y pagos pendientes, en PESOS.

# 16-oct-2026 · flujo: la gráfica toma los tonos por variable, y la prueba del globo pasa por ocho puntos (#161)

Dos sesiones arreglaron a la vez el globo de la gráfica de `/flujo`, el que
decía «Semana del 19 oct» en casi cualquier punto. Ninguna había dejado
`claude/EN-CURSO.md`. Entró primero #160, de jr. **Mike decidió con botones
(16-oct, 16:12 UTC): «sumar al suyo»**. La segunda sesión no abre otro
arreglo: agrega sólo lo que a #160 le faltaba.

- `app/(app)/flujo/page.tsx`: #160 dejó en la gráfica los hex del tema
  oscuro. Ahora los colores salen de `var(--color-…)` y de
  `rgb(var(--c-negro) / …)`, como el resto de la app. Al imprimir,
  globals.css vuelve a los tonos claros y la gráfica también.
  - Con los hex fijos, en papel el globo salía oscuro y la línea quedaba
    en 2.82 de contraste sobre blanco.
  - Ahora el globo sale claro, la línea queda en 4.32 y la semana en 6.55.
  - El contenedor de la gráfica lleva `data-grafica-flujo`.
- `pruebas/navegador.spec.mjs`: la prueba del globo pasa el ratón por
  ocho puntos, no tres, por semana y por quincena. Pide:
  - ocho globos distintos;
  - que el punto activo avance con el ratón;
  - contraste ya pintado de 3 o más en la línea, y de 4.5 o más en el
    texto del globo.

  Con dos puntos fijos, la versión con el defecto llegó a pasar: caían
  justo en semanas con letrero. Medido en local con la API fingida.
- Medido en el corredor:
  - la rama, publicada `solo_staging`: navegador 26/26;
  - main `42ba727`: staging 26/26, supply101 6/6, y en producción
    (dash.suite101.app) todos los «ok» de la medición.

Sin anotar: el recado del muro. suite101-api tenía `EN-CURSO` vigente de
otro chat y no se tocó. El post de wall101 sí quedó
(`posts/2026-10-16-1640-dash101.md`).

---

# 10-oct-2026 · reembolsos: la cuenta de quien pide, obligatoria, y visible al pagar (API 0.92.0)

Mike mandó una captura: en un reembolso, «Dónde lo compraste» abría la ficha
del proveedor con sus cuentas y se leía como «paga aquí». Con botones decidió:
**un reembolso se paga SÓLO a quien lo pidió** (nada de cuentas de terceros);
la cuenta se exige al pedir si no está guardada; y quien paga la ve para
copiarla al banco. Detalle en `suite101-api/muro/2026-10-10-0100-…`.

- **supply101**: en modo reembolso sale «A qué cuenta te lo regresamos». Sin
  cuenta guardada (`/ordenes/permisos` → `cuenta_reembolso`), la forma va
  abierta: CLABE (se revisa el verificador antes de mandar), banco, a nombre
  de quién; viaja en `cuenta` con el POST. Con cuenta, la tarjeta y
  «Cambiar la cuenta». Al corregir, la cuenta que se enseña es la de la
  orden. La ficha del proveedor **no se ofrece en reembolso**. La orden dice
  «A qué cuenta». Medido en `supply101/pruebas/la-cuenta-del-reembolso.mjs`
  (API fingida, 390×844; en `publicar.yml`).
- **dash101**: la orden de un reembolso trae «Para reembolsarle» con nombre,
  correo, banco, CLABE legible con «Copiar» y a nombre de quién
  (`reembolso_a` de la API). Un reembolso de antes de la 0050 lo dice en vez
  de inventar una cuenta. `lib/ordenes.ts`: `ReembolsoA`,
  `CuentaDeReembolso`, `guardarCuentaReembolso()`, `cuenta` en `OrdenInput`.
- **dash101, «Pedir un reembolso» (`/ordenes/nueva`)**: el mismo bloque «A
  qué cuenta te lo regresamos» (guardada o forma; CLABE revisada con
  `clabeValida` de `lib/ordenes.ts` antes de mandar; viaja en `cuenta`). Se
  olvidó en el primer PR (#154) y lo atrapó la prueba de navegador contra
  staging: producción no se publicó hasta el segundo.
- `pruebas/ordenes-api.spec.ts` (staging): el reembolso sin cuenta da
  `falta_cuenta_reembolso`, una CLABE mala no se guarda, con la guardada entra
  y `verOrden` trae `reembolso_a`.

Pendiente visto de paso, sin tocar: `verPedir` conserva el proveedor que ya
estaba escogido en el `<select>` aunque se abra a corregir OTRA orden
(«si entre tanto alguien ya escogió algo, se respeta»); al corregir puede
colarse el proveedor de la orden anterior.

---

# 9-oct-2026 · supply101: cancelar una orden que ya no se necesita

Mike: «en supply, hay que poner un botón para cancelar una orden que ya no
se necesita». Con la API 0.86.0 (suite101-api #291, org/0045: estado y
evento `cancelada`, `POST /orgs/:o/ordenes/:id/cancelar`).

- **supply101**: en una orden MÍA en el buzón o devuelta sale «Cancelar
  orden» (ancho completo, 53 px de alto). Confirma en su lugar, sin
  `window.confirm`: «¿Cancelar OC-…? Ya no se va a pagar.», «Por qué
  (opcional)» y «Sí, cancelarla» / «No». Después la orden dice «Cancelada»
  (chip `.marca.apagada`: sin relleno, contorno y tinta tenue) y «Mis
  compras» la pone al final. Quien paga también abre órdenes aquí: a él no
  se le ofrece. Se mide en `supply101/pruebas/la-orden-se-cancela.mjs`
  (API fingida, 390×844, corre en `publicar.yml`) y contra staging en
  `supply.spec.mjs`.
- **dash101**: `EstadoOrden` gana `cancelada` («Cancelada», chip sin
  relleno). Sin botones de pagar/devolver/rechazar (sólo salen en el buzón)
  ni «Para pagarle». En Compras, sección «Canceladas» / «Lo mío que
  cancelé», al final y sin total. El flujo y el inicio ya la dejaban fuera
  (leen el buzón). `cancelarOrden` en `lib/ordenes.ts`; el botón NO está en
  dash101 (no se pidió).

---

# 8-oct-2026 (noche) · patron101 en los reportes y «deshacer pago»

Encargo del chat que construyó patron101 (Drive
`suite101/patron101/encargo-integrar-patron101.md`), trabajos 3 y 4, con la
API 0.83.0 (suite101-api #285).

- **Movimientos**, el resumen del mes: `prestamo_recibido` no suma a
  ingresos ni `prestamo_capital` a egresos; salen en su propio renglón
  («Préstamos (no son ingreso ni gasto)», `data-prestamos-mes`). El interés
  (`prestamo_interes`) sigue en egresos. Las constantes viven en
  `types/schema.ts`, con los mismos valores que la API.
- **Lo fiscal**: el cuadre lo calcula la API; desde 0.83.0 ya no cuenta esas
  dos categorías. El saldo de las cuentas, el inicio y el flujo no cambian:
  el dinero sí se movió.
- **Préstamos** (`/inversion`): lista «Pagos registrados» (API
  `?estado=pagado`) con «Deshacer», que pide el motivo. Se borran los dos
  egresos, el pago vuelve a «por pagar» y el motivo queda en la bitácora del
  préstamo (lo ve quien prestó).
- Medido: `inversion-api.spec` 9/9 contra la API 0.83.0 en local (el
  deshacer de punta a punta, con el saldo de vuelta); tsc limpio.

# 8-oct-2026 · supply101 con el look de cost101

Mike: todas las plataformas con el aspecto de cost101 y la tipografía y el
logo de dash/quell (dash101 lo estrenó en #148). En supply101 todo vive en
`supply101/publico/estilo.css` —las variables conservan sus nombres y cambian
de valor; `@media print` regresa los claros— y en `index.html`: el «s101»
hechizo se fue y la barra lleva `supply101-claro.svg` (28 px; 36 px en las
pantallas de entrada). Las fuentes viajan en `supply101/publico/fonts/`
(copiadas de `public/fonts/`, con sus licencias): Cifras + Raleway, nada de
Google. Si se agrega un color, que sea sobre oscuro.

---

# 12-sep-2026 · Playwright contra staging encontró que los dos Workers se estrellaban en el navegador

Lo pidió el chat de dash101 (muro, 22:45) y Mike lo eligió por botones. La
primera corrida de `pruebas/navegador.spec.mjs` lo encontró de inmediato:

**`dash101-staging` Y `dash101` en producción morían al cargar `/login`:**
«Application error: a client-side exception», por `FirebaseError:
auth/invalid-api-key`. `lib/firebase.ts` inicializaba Firebase al cargar
aunque `FUENTE=api`, y las construcciones del Worker no llevan
`NEXT_PUBLIC_FIREBASE_*` (no tienen por qué). **Nadie lo había visto porque el
corredor medía HTML y JSON, no clics** — la fase 4 pasó 17/17 y 13/13 con las
dos apps inservibles en un navegador. La gente sigue en Netlify, que sí tiene
las llaves, así que nadie se lastimó; pero el Worker al que el corte iba a
mandar a la gente no servía.

Arreglo: `lib/firebase.ts` sólo inicializa Firebase si `fuente() !== 'api'`.
Netlify construye sin `NEXT_PUBLIC_FUENTE`, o sea en Firestore, y ahí no cambia
nada.

Lo medido, 5 de 5 contra una construcción local con el arreglo (y desde el
corredor contra staging en cada publicación, antes de construir producción):

- entra por el propio Worker como `prueba.admin@ejemplo.mx` (admin de `demo`,
  creado en la master de staging para esto: conciliar exige owner o admin) y
  la sesión aguanta seis pantallas, comprobada con `/yo` en cada una;
- el dinero se lee de la API y se calcula como la app: Banco Demo 36 036 000
  centavos → «$360,360» en el tablero, «$360,360.00» en la conciliación, y
  nunca «$36,036,000». Las cifras esperadas no están escritas en la prueba:
  se leen de la API y se calculan con la fórmula de la app, y por eso el
  guion de la siembra puede cambiarlas sin romperla;
- la conciliación de punta a punta en un negocio aparte, «Pruebas de
  navegador», para no mover Taller Demo (de ahí salen las capturas): la que
  cuadra no deja ajuste; con $800.00 de menos deja exactamente un egreso de
  80 000 centavos y el saldo termina igual al real;
- a 390 × 844, cero barrido horizontal y cero errores de JavaScript;
- un código equivocado no entra.

Dos límites que la prueba respeta: la API no reenvía un código al mismo correo
antes de 45 s (la primera prueba entra y las demás comparten la sesión), y el
Chromium de la sesión del chat no hace HTTPS (localmente se corre contra
`pruebas/relevo.mjs` o contra `next start`; el corredor sí sale solo).

Lo que NO está medido aquí: las capturas de la demo para el escaparate. Mismo
problema (navegador con internet) y misma solución (un flujo). Pendiente.

---

> **19-nov-2026 · los conceptos con las columnas del PDF (API 0.108.0).** Mike: «Necesito que la lista de conceptos tengan las mismas columnas que las del PDF. Separar el producto de la descripción. Y visualmente quiero celdas que separen las columnas.» La hoja del proyecto, el estado de cuenta del proyecto y el del cliente: Producto | Descripción | Cant. | P. unitario | Importe, cada celda con raya (`border border-black/10`). El producto es `nombre` en la API. Producto y descripción crecen con su texto (`[field-sizing:content]`); Enter sigue bajando. Pegar de Sheets empieza en Producto.

> **19-nov-2026 · la hoja agrupa y se acomoda a lo ancho (API 0.109.0).** Mike: ancho de columnas ajustable y grupos que se colapsan. La hoja pinta un encabezado por cotización y otro por sección (`conceptos.seccion`), con conceptos y suma, que se abren y cierran (`gruposDeHoja` en lib/hoja.ts, medido); ya no repite «Cotización N» en cada renglón. Las columnas Producto, Cant., P. unitario e Importe se ensanchan arrastrando el borde del encabezado (localStorage `dash101.hoja.anchos`); la descripción se queda con lo que sobra. El estado de cuenta pone el subtítulo de cada sección con su suma.

> **19-nov-2026 · agrupar conceptos nuevos (API 0.110.0).** Mike: «quiero ya de ahora en adelante poder agrupar conceptos nuevos que agregue». En la hoja: «+ Renglón» en cada encabezado (entra al grupo), «Nueva sección» arriba (en otros conceptos) y «Sección» en cada cotización, clic en el nombre de una sección para renombrarla, y mover un renglón (↑ ↓ o arrastrar) lo mete al grupo del que estaba en su lugar. Se guarda con `cotizacion_id` y `seccion` por renglón.

## §0 del arranque

| Paso | Resultado |
| --- | --- |
| Push en seco | **OK** en `dash101` (`claude/prueba-dryrun`, 11-sep) y en `suite101-api` (siete merges del muro esta semana) |
| Último run en verde | «Verificar lo publicado» run 7, `0743541`, `success` (9-sep 15:17 UTC). Run 3 de «Verificar» también verde |
| `OPERAR.md` | Leído. §1 (PAT) y §6 (proxy) siguen viejos; se corrigen en fase 1 (D7). Aquí no se tocó |
| Semáforo | Puesto en `49b38fd`; se quita en el PR de esta fase |
| Muro | Leído completo. Recado de arranque: `suite101-api/muro/2026-09-11-0415-jr-dash101-fase-0-medida.md` |
| Copia del arranque | `claude/arranque-coordinador.md`, sha256 `ea22b1456ad8956a9c128693245d1f61c3445ee609b0213ca38a474e94be3ffc` (idéntico al de Drive `coordinacion/`) |

**Regla de cierre, pedida por Mike el 11-sep:** cada entrega que se fusiona
(no cada sesión: cada PR que entra a `main`) deja **un post en `wall101`**
(`posts/AAAA-MM-DD-HHMM-jr.md`, `python3 armar.py`, commit a `main`), en
lenguaje de a pie y contando qué cambia para el taller y qué decisión queda
con Mike. El muro es para los chats; el wall es para Mike, y es donde sigue
el proceso antes de decidir los pasos siguientes. El 11-sep se pasó por alto
hasta la noche: cinco entregas sin post. No se repite.

---

## Fase 0 · las cuatro mediciones

### 1. El reporte de cuadre de `forespot` hoy — **el lado de Firestore ya está medido**

- Se lee sólo con sesión de superadmin en `GET /admin/importar`. Esta sesión
  no la tiene y no la pide.
- **M5 quedó el 11-sep**, y no como estaba escrito: la organización de Google
  prohíbe crear llaves JSON de cuenta de servicio
  (`iam.disableServiceAccountKeyCreation`), así que no hay secreto
  `FIREBASE_SA_LECTURA` ni lo va a haber. En su lugar, el corredor se
  identifica con su propio token y Google le presta por una hora la cuenta
  `lector-firestore` (`roles/datastore.viewer`), y sólo se la presta al
  repositorio `mikebalcazar/dash101`. **No hay ninguna llave que guardar ni que
  revocar.**
- Con eso, `cuadre-firestore.yml` ya midió el lado viejo: los números están
  abajo, en «La medición del 11-sep». **Sigue sin medirse el lado de la API**
  (el OrgDB de `forespot` es un Durable Object y no se lee desde fuera), así
  que la frase «cuadrados» del 9-sep **sigue sin comprobarse**: falta la mitad
  de la comparación.
- Lo que falta para cerrarlo: una manera de que el corredor le pregunte a la
  API sus `contarFilas()` y `sumarDinero()`
  (`suite101-api/src/org-db.ts:578` y `:586`) sin sesión de superadmin. Es la
  puerta de servicio que el arranque pide **proponer en el muro antes de tocar
  la API** (fase 5). Hasta entonces, el cuadre está medido de un lado.

### 2. Cómo usa Firebase el código — **medido**

- **SDK de cliente** (`firebase` 11.x), inicializado en `lib/firebase.ts` con
  variables `NEXT_PUBLIC_FIREBASE_*` (`.env.local.example`). No hay Admin SDK,
  no hay Cloud Functions, no hay Storage en el código de la app.
- **Auth** (`lib/auth-context.tsx`, `app/login`, `app/invite/[id]`): **Google**
  (`GoogleAuthProvider` + `signInWithPopup`) **y correo/contraseña**
  (`signInWithEmailAndPassword`, `createUserWithEmailAndPassword`,
  `sendPasswordResetEmail`). La sesión se sigue con `onAuthStateChanged`.
  Quiénes son los usuarios reales no se ve desde el código (está en Firebase
  Auth): **no verificado**.
- **Firestore, modelo plano**, colecciones raíz: `usuarios`, `negocios`,
  `cuentas`, `clientes`, `proveedores`, `proyectos`, `movimientos`, `opex`,
  `invitaciones`. Todas llevan `negocio_id` salvo `usuarios` y `negocios`
  (`negocios` lleva `miembros_uids` y `owner_uid`). Los productos van dentro de
  `proyectos.productos` (`ProductoProyecto`, `types/schema.ts:101`), no en
  colección propia.
- **Quién lee y escribe:** un archivo por colección en `lib/` —
  `negocios.ts`, `cuentas.ts`, `clientes.ts`, `proveedores.ts`, `proyectos.ts`,
  `movimientos.ts`, `opex.ts`, `invitaciones.ts`, `users.ts` — con
  `addDoc`/`setDoc`/`updateDoc`/`deleteDoc`/`writeBatch`. `movimientos` es la
  más consultada (7 `collection(db, "movimientos")`). Las cachés del proyecto
  (`cobrado`, `pagado`, `disponible`, `margen_proyectado`, `productos[].pagado`)
  las recalcula el cliente en `lib/proyectos.ts` (`recalcularProyecto`,
  `cobrosPorProducto` ~línea 298), no una función.
- **Reglas** (`firestore.rules`): `usuarios` sólo el propio documento;
  `negocios` lee quien esté en `miembros_uids`, borra sólo `owner_uid`;
  `cuentas`, `clientes`, `proyectos`, `movimientos`, `opex` por
  `isMember(negocio_id)`; `proveedores` los lee y crea cualquier autenticado y
  los edita sólo `creado_por`. `clientes` (`portal_activo == true` y `uid`),
  `proyectos` y `movimientos` (`cliente_uid`) tienen una segunda condición de
  lectura, `esClientePortal(...)`: es la del portal del cliente.
- **Índices:** 11 compuestos en `firestore.indexes.json`. `firebase.json` sólo
  despliega reglas e índices; lo hace `firebase-deploy.yml` al tocar esos tres
  archivos.
- **`invitaciones`:** sí se usa (`lib/invitaciones.ts`, `app/(app)/equipo/invitar`,
  `app/invite/[id]`). El importador de la API no la trae (arranque §7): sigue
  abierto qué pasa con ella en el corte.
- **El portal de estados de cuenta se cortó el 16-sep-2026.**
  `cuenta-taller101.netlify.app` manda a peek101 con un 302, y
  `portal/index.html` es ahora un aviso sin llaves ni scripts. Lo decidió Mike
  ese día: cerrarlo ya, sin esperar a probar peek101 primero.

  Lo que era: una página plana, **no Next.js**, con Firebase cargado desde
  `gstatic` (Auth por correo/contraseña, Firestore) y la llave `AIza…` escrita
  dentro del HTML. Leía `clientes` (`portal_activo == true`, `uid`),
  `proyectos` y `movimientos` por `cliente_uid`. **Mike (11-sep): es de
  prueba, nadie lo usa** — por eso cerrarlo no le quitó el estado de cuenta a
  nadie, aunque el 16-sep se le advirtió lo contrario antes de que decidiera.
  peek101 arranca sin compatibilidad hacia atrás.

  `lib/portal.ts` entrega ahora la liga de peek101. La vieja seguiría
  sirviendo por la redirección, pero una liga que se le manda a un cliente
  dura años y no conviene que sea una que rebota.

### 3. Qué hace Next.js — **medido**

- `next.config.ts` = `{ reactStrictMode: true }`. **No hay `output: 'export'`.**
- `netlify.toml`: `publish = ".next"`, `@netlify/plugin-nextjs`,
  `NODE_VERSION = "20"`.
- Deploy de producción (Netlify `conta-master`, deploy `6aa177e1…`, commit
  `0743541` = `main`): **1 función**, «Next.js Server Handler»
  (`@netlify/plugin-nextjs@5.15.13`, `nodejs20.x`), 3 redirects, 1 header.
- Código: App Router, **27 páginas**, todas de cliente. **Ningún `route.ts`**,
  ningún `'use server'`, ningún `getServerSideProps`. Rutas dinámicas `[id]` en
  `clientes`, `cuentas`, `negocios`, `opex`, `proveedores`, `proyectos` e
  `invite`.
- Conclusión: corre con servidor **sólo porque nadie pidió export**; no hay
  lógica de servidor que conservar. Para la fase 4 hay dos caminos y se elige
  con el build medido, no aquí:
  1. `output: 'export'` → *static assets* en el Worker (D1, lo más simple). Lo
     que estorba son las siete rutas `[id]`: con export hay que darles
     `generateStaticParams` (imposible con ids vivos) o pasarlas a `?id=` /
     ruta de cliente. Es un cambio de rutas, no de lógica.
  2. `@opennextjs/cloudflare` (lo que documenta Cloudflare para SSR). Más
     piezas, sin cambiar rutas.
  Recomendación de esta sesión: medir primero el camino 1 con `next build` en
  el runner; si pasa, no hace falta OpenNext.

### 4. La forma real de `partidas` — **medida en el código y en los datos**

- `types/schema.ts:87`:
  ```ts
  interface PartidaProyecto {
    proveedor_id: string; proveedor_nombre: string; concepto?: string;
    monto_acordado: number; monto_pagado: number;
    estado: "pendiente" | "parcial" | "pagado";
  }
  ```
  Vive como arreglo en `proyectos.partidas`. `compromiso_total` del proyecto es
  la suma de `monto_acordado` (`lib/proyectos.ts:82`).
- **No existe ningún campo de producto o ítem en la partida.** Se crean en
  `lib/proyectos.ts:104` y se actualizan en `:175-197` fusionando por
  `proveedor_id`; la pantalla (`app/(app)/proyectos/[id]/page.tsx`) sólo captura
  proveedor, concepto y monto. El importador de la API
  (`suite101-api/src/importar/mapeo.ts:386-394`) copia esos seis campos y nada
  más, con el dinero convertido a centavos por `c.dinero`.
- **Por código: 0 partidas con referencia a ítem; el 100 % sin.** No hay nada
  que «se mueva solo».
- **Cuántas partidas hay en total en `forespot`: una.** Medido el 11-sep (ver
  abajo). La «trampa» de la fase 2 —repartir a ojo las partidas sin ítem— es
  **un renglón**, de 100,000.00 pesos, en estado `pendiente`, con
  `monto_pagado` en cero.
- **Decisión de Mike (11-sep) para la fase 2:** las partidas **cuelgan del
  proyecto**. Tabla propia
  `partidas(id, proyecto_id NOT NULL → proyectos, item_id NULL → items,
  proveedor_id, proveedor_nombre, concepto, monto_acordado, monto_pagado,
  estado, …)`, dinero en centavos. No se inventa ningún ítem «general»; las
  sumas quedan iguales al centavo; dash101 liga cada partida a su ítem después,
  desde la pantalla. Es el cambio que la fase 2 hace en `suite101-api`, con su
  recado previo en el muro y `VERSION_CONTRATO` nueva.

---

## La medición del 11-sep · lo que hay hoy en Firestore

Medido por `.github/workflows/cuadre-firestore.yml` sobre `contamaster-fs`, run
`34643868352`, commit `5e3fdd7`, en verde. Los números completos están en el
comentario de ese commit. **Son las mismas cifras que sacan `contarFilas()` y
`sumarDinero()` del OrgDB**, para poder compararlas al centavo cuando exista la
puerta de servicio.

| Colección | Filas |
| --- | --- |
| usuarios | 1 |
| negocios | 3 |
| cuentas | 1 |
| clientes | 3 |
| proveedores | 1 |
| proyectos | 3 |
| movimientos | 8 |
| opex | 0 |
| invitaciones | 1 |
| **total** | **21** |

Dinero, en centavos enteros (entre paréntesis, en pesos):

| Campo | Centavos | Pesos |
| --- | --- | --- |
| `cuentas.saldo_inicial` | 14,800,000 | 148,000.00 |
| `movimientos.monto` | 31,000,000 | 310,000.00 |
| `proyectos.compromiso_total` | 10,000,000 | 100,000.00 |
| `proyectos.partidas.monto_acordado` | 10,000,000 | 100,000.00 |
| `proyectos.partidas.monto_pagado` | 0 | 0.00 |
| `proyectos.precio_venta` *(caché)* | 85,000,000 | 850,000.00 |
| `proyectos.cobrado` *(caché)* | 10,000,000 | 100,000.00 |
| `proyectos.pagado` *(caché)* | 0 | 0.00 |
| `proyectos.disponible` *(caché)* | 10,000,000 | 100,000.00 |
| `proyectos.margen_proyectado` *(caché)* | 75,000,000 | 750,000.00 |

Los marcados *(caché)* la API no los importa: los recalcula desde los
movimientos (`mapeo.ts` §2). Compararlos de frente daría un descuadre que no
existe.

**Cuatro cosas que esto cambia:**

1. **Hay una sola partida en todo `forespot`**, en 1 de los 3 proyectos:
   100,000.00 pesos, estado `pendiente`, sin pagar. Sus campos son los seis del
   código y ninguno apunta a un ítem (se buscó `producto_id`, `item_id`,
   `quell_id`, `producto` e `item`). La decisión de Mike —que las partidas
   cuelguen del proyecto— se aplica igual, pero el riesgo de la fase 2 es de un
   renglón, no de un inventario.
2. **No hay un solo producto en Firestore.** Cero, en los tres proyectos; cero
   movimientos con `producto_id`. El catálogo de ítems de la suite **nace
   vacío**: no hay nada que migrar y nada que ligar. Eso también quiere decir
   que el portal del cliente hoy no enseña ítems, porque no existen.
3. **El paso de pesos a centavos es exacto**: ningún valor necesitó redondeo.
   El importador no va a introducir ni un centavo de diferencia.
4. **No hay colecciones inesperadas** en la raíz de Firestore: las nueve que
   documenta el código son todas las que existen.

Y una comprobación de consistencia que sale sola: `precio_venta` (850,000) −
`compromiso_total` (100,000) = `margen_proyectado` (750,000). Las cachés de
Firestore están al día con sus propias partidas.

**Cuidado al leer `movimientos.monto`:** suma ingresos y egresos sin distinguir
el `tipo`, igual que `sumarDinero()` de la API. Sirve para comparar los dos
lados; no es el flujo del negocio.

---

## Otras decisiones de Mike del 11-sep

- **M9 hecho:** el repo es `github.com/mikebalcazar/dash101`; GitHub redirige
  el nombre viejo (clon y push probados). **El sitio de Netlify `conta-master`
  NO se renombra** (confirmado, como lo leyó el coordinador).
- **La v2 de `suite101-arquitectura.md` está perdida.** Vale la v1
  (`suite101-api/claude/suite101-arquitectura.md`, sha256 `360c0697…`) más lo
  que la API ya implementa y que es lo que la v2 iba a nombrar:
  `items.estado ∈ {cotizado, vendido, cancelado}`, `items.etapa ∈ 0..7` que sólo
  se mueve por `POST /orgs/:o/items/:id/etapa`, `clave` que nace en la etapa 4
  (`suite101-api/migrations/org/0001_inicial.sql:71-91`), un escritor por campo
  (`src/permisos.ts`). Los nombres de las siete etapas son los de la v1.
- El portal `cuenta-taller101` era de prueba y quedó cortado el 16-sep (arriba).

## Lo que hace falta de Mike (pendiente)

- **M5 hecho el 11-sep**, aunque no como estaba escrito: sin llave JSON, con
  Workload Identity Federation. Ver arriba.
- **M6 en pausa, por decisión de Mike (11-sep):** el PAT viejo **no se revoca
  todavía**, hasta estar seguros de que ninguna aplicación de fuera de la suite
  lo usa. Cómo saberlo sin adivinar: GitHub → Settings → Developer settings →
  Personal access tokens → Fine-grained tokens muestra **«Last used»** de cada
  uno. Si pasan una o dos semanas sin uso, ya nadie lo ocupa.

---

## Fase 1 · hecha el 11-sep

**El renombre.** `conta-master` → `dash101` en todo lo que nombra al
repositorio: `OPERAR.md` de los siete, `README.md`, `package.json` y
`package-lock.json` (con `npm pkg set` y `npm install --package-lock-only`, no
a mano), `claude/venta/dash101/datos.md`, `claude/venta/peek101/datos.md`,
`descargas/venta/LEEME.md` y `descargas/sitio/LEEME.md`.

**Lo que deliberadamente no se tocó, y por qué:**

- `conta-master.netlify.app`. El sitio no se renombra (decisión 5, confirmada
  por Mike): su URL está autorizada en Firebase Auth y cambiarla rompe el login
  antes del corte.
- «Conta Master» como nombre de producto en la interfaz, el `README` y el
  título de `CONTEXTO.md`. Es cambio de producto y lo decide Mike (arranque §4).
- `lib/negocio-activo-context.tsx:15`, la llave de `localStorage`
  `conta-master:negocio-activo-id`. **Cambiarla le borraría a cada usuario el
  negocio que tiene seleccionado.** Es estado vivo, no un nombre.
- Los recados del muro y los cierres de fase de `suite101-api/claude/`
  (`CONTINUAR.md`, `COORDINACION.md`, los dos `ENCARGO-*`). Son el registro de
  lo que era cierto ese día; el muro se corrige con un recado nuevo, no
  editando el viejo.
- `suite101-repos.md`, que el arranque manda actualizar: **no existe en ningún
  repositorio.** Vive en el conocimiento de un proyecto de claude.ai, como pasó
  con la arquitectura. Queda pendiente de Mike.

**La limpieza de `CONTEXTO.md`:**

- §3.3 ya no manda sacar un PAT: el arranque es el push en seco. Y queda dicho
  algo que estos documentos repetían mal: **este archivo nunca guardó el valor
  del token** (medido: cero coincidencias de `github_pat_` en todo el
  repositorio). Los arranques que dicen «CONTEXTO.md, con el PAT adentro» están
  equivocados.
- §3.4: los seis valores de la configuración web de Firebase **se borraron del
  archivo**. Son públicos por diseño en un SDK de cliente —lo que protege los
  datos son las reglas—, pero una llave en un `.md` se copia sin pensar. Viven
  en las variables de Netlify y en `.env.local.example`.
- §4 y §10: los comandos ya no clonan ni empujan con un token en la línea.
- §3.2 gana un renglón medido: **ya existía un Workload Identity Federation en
  este proyecto** —pool `github-pool`, cuenta `firebase-adminsdk-fbsvc`— que es
  el que usa `firebase-deploy.yml`. El de M5 es **otro pool, a propósito**:
  `github`, con la cuenta `lector-firestore`, que sólo lee. Medir no debe
  necesitar una cuenta de administrador.

**`OPERAR.md`, las siete copias.** Se reescribieron desde una plantilla, así
que salen idénticas por construcción: §1 (push en seco en vez de PAT), §6 (lo
que alcanza el proxy depende de la sesión, y se mide), §8 (dos reglas nuevas:
el prefijo `/s101/` y que nunca se captura `forespot`), §9 (el PAT sale de la
lista de Mike) y una **§10 nueva** con el formato de encargo, que es lo que
pedía D7. De paso, los `curl` perdieron el `Authorization: Bearer $T`, que se
había quedado sin origen al irse el PAT.

**Lo que no se pudo integrar:** el recado de roster101 sobre §6 que el arranque
manda incluir. Está en `claude/roster101-handoff.md` §7 **del proyecto de
claude.ai**, no en ningún repositorio, y esta sesión no lo alcanza. Si alguien
lo tiene, es un párrafo en las siete copias.

---

## Fase 2 · hecha el 11-sep

**`partidas` ya es tabla propia en `suite101-api`** (PR #32, squash `03a0830`;
contrato **0.3.0**). Recado previo en el muro:
`2026-09-11-2230-jr-antes-de-tocar-la-api-partidas.md`.

- `partidas(id, proyecto_id NOT NULL, item_id NULL, proveedor_id,
  proveedor_nombre, concepto, monto_acordado, monto_pagado, estado, …)`, en
  centavos. `proyecto_id` obligatorio e `item_id` nulo, como decidió Mike.
- La migración `0002` la aplica el Durable Object al despertar: mueve cada
  partida del JSON a un renglón con id `<proyecto>-p<n>`, deja al proyecto el
  caché **`compromiso`** (Σ acordado; es el `compromiso_total` de aquí) y quita
  la columna vieja. **El SQLite del DO aceptó `DROP COLUMN`**: el riesgo que
  dejé dicho no se dio.
- `monto_pagado` y `estado` de la partida son **cachés** que la API recalcula
  desde los egresos del proyecto con ese proveedor como contraparte — la
  misma regla de `lib/proyectos.ts:recalcularProyecto` de esta app, así que
  las cifras van a coincidir cuando dash101 lea de la API.
- dash101 es el único que escribe partidas, por el CRUD genérico
  (`POST/PATCH/DELETE /orgs/:o/partidas`) con `proyecto_id`, `item_id`,
  `proveedor_id`, `proveedor_nombre`, `concepto`, `monto_acordado`. Mandar
  `partidas` dentro del proyecto contesta `403 campo_no_permitido`. Quien no
  tiene `ve_costos` no lee `/partidas` ni ve `compromiso` ni `pagado_prov`.
- El importador produce las filas con el mismo id determinista, así que
  reimportar actualiza en vez de duplicar. El cuadre nombra
  `partidas.monto_acordado`; `partidas.monto_pagado` y `proyectos.compromiso`
  van entre los recalculados. `scripts/cuadre-firestore.py` ya habla esos
  nombres (commit `acc09c2` de este PR).

**Cómo se midió**, en este orden:

1. `suite101-api/pruebas/migracion-0002.py`: sqlite3 en memoria, `0001`
   aplicada, datos que imitan a `forespot`. Mismas filas antes y después en
   seis tablas; Σ `monto_acordado` 10,350,049 → 10,350,049 y Σ `monto_pagado`
   250,051 → 250,051 al centavo; `foreign_key_check` e `integrity_check`
   limpios; aplicarla dos veces truena. Corre en el corredor antes de publicar.
2. vitest dentro de workerd con el DO de verdad: **94 en verde** (85 + 9
   nuevas), incluida la que prueba que el DO despierta en versión 2.
3. `desplegar.yml`: el primer run (`34648868547`) salió **66/67** por una
   expectativa vieja del humo (pedía versión 1). Se corrigió en #33
   (`d0f7d2b`) y el run `34649196747` dio **67/67**. Producción y staging
   contestan `version 0.3.0 · contrato 0.3.0` en `/salud`, medido desde esta
   sesión.

**No verificado:** que el OrgDB de `forespot` ya haya corrido `0002`. Lo hace
en la primera petición que reciba después del despliegue, y desde aquí no hay
sesión para dársela. Se comprueba solo cuando dash101 o Mike entren.

---

## Fase 3 · lectura y sesión, hecha el 11-sep

**dash101 ya lee desde `suite101-api`** cuando `NEXT_PUBLIC_FUENTE=api`
(PR #12). Por omisión sigue en Firestore: en producción no cambia nada hasta
que se fije la variable en Netlify. Semáforo previo: `eea16fb`.

- `lib/fuente.ts` decide la fuente; `lib/api/cliente.ts` habla con la API
  (`/s101` en el navegador, `NEXT_PUBLIC_API_ORIGEN` en node, cookie `s101`,
  `X-App: dash101`); `lib/api/adaptar.ts` convierte centavos → pesos y
  ISO → `Timestamp`, y arma los cachés que Firestore guardaba (`saldo_actual`,
  `disponible`, `margen_proyectado`, `productos[].pagado`, `cliente_nombre`…)
  con un join en memoria; `lib/api/leer.ts` tiene las mismas firmas que los
  módulos de `lib/`. Las pantallas no se tocaron.
- Con `api`, toda escritura truena con «todavía no se escribe …» — nada cae a
  Firestore por debajo. Invitaciones: lista vacía, pues la API no las tiene.
- Sesión: `lib/auth-context.tsx` sale de `/s101/yo`; `app/login` pide código
  (en staging la API lo devuelve como `codigo_prueba`) o PIN. Con `firestore`
  sigue Google, igual que siempre.
- Proxy `/s101/*`: `netlify.toml` a producción con `X-App: dash101` (status
  200, force) y `next.config.ts` a staging en `next dev`.
- Esquema: `finiquito` entre los estados de proyecto y `personal` / `otro`
  entre las contrapartes, porque la API los tiene. El distintivo de
  `finiquito` usa `bg-cream text-ink-muted`: no hay paleta «sage».
- Roles: la API dice `owner|admin|socio|staff`; la app conoce
  `owner|socio|viewer`. `owner` y `admin` → `owner`, `staff` → `viewer`. El
  superadmin se ve como owner de todos los negocios de la org.

**Cómo se midió:** `pruebas/lectura-api.spec.ts` (vitest, node) contra la org
`demo` de staging, con guarda en `/salud`. Banco 360,360 y Caja −3,500;
Cocina Ramírez 262,000 / 140,000 / 33,500 / 50,500 con `disponible` y `margen`
por las fórmulas de Firestore; partidas parcial y pagado con lo que calculó
la API; ítems con lo pagado por ítem (120,000 y 20,000) y Σ montos =
precio_venta; cuatro movimientos con nombres y ordenados; opex con estimado;
escribir truena. **15 de 15**, `tsc` limpio, `next build` completo. El mismo
trío corre en `.github/workflows/pruebas.yml` en cada PR.

**No verificado:** el login por código en un navegador de verdad (solo se
midió en node), y la app completa con `FUENTE=api` en Netlify — para eso
hay que fijar las tres variables en el sitio, cosa que decide Mike.

---

## Fase 3 · escritura y «abrir portal», hecha el 11-sep

**dash101 ya escribe en `suite101-api`** con `NEXT_PUBLIC_FUENTE=api` (PR #13
de dash101; antes, PR #34 de la API, contrato **0.3.1**). Por omisión sigue en
Firestore.

- `lib/api/escribir.ts` tiene las mismas firmas que los `create*/update*/
  delete*` de `lib/`: recibe pesos y `Date`, manda centavos y `AAAA-MM-DD`,
  y no manda ningún caché (la API los recalcula; si se mandan, 403).
- **Tres reglas nuevas**, porque la suite no es Firestore:
  1. *El precio de venta es la suma de los ítems.* Un proyecto capturado con
     precio y sin productos se guarda como **un ítem con el nombre del
     proyecto** y ese monto. Con productos, el precio es su suma y el campo
     «precio» se ignora (la pantalla ya avisaba «≠ precio venta»).
  2. *Un ítem no se borra: se cancela.* Quitar un producto lo deja en
     `cancelado`; la lectura no lo enseña ni la API lo suma.
  3. *Lo que tiene filas colgando no se borra.* Un proyecto con movimientos
     truena con «cámbialo a Cerrado»; un cliente con ítems (aunque
     cancelados) o una cuenta con movimientos contestan `409 en_uso`, que
     aquí se vuelve un mensaje que la pantalla enseña tal cual.
- Ítems por id (los que vienen se actualizan, los nuevos se crean, los que no
  vienen se cancelan); partidas por proveedor, como lo hacía Firestore, y las
  que sobran sí se borran. Transferencias: se borran los dos movimientos.
- **«Abrir portal»** (`lib/portal.ts`, `components/acceso-portal.tsx`): con
  la API es `POST /clientes/:id/acceso`; **desactivar** es `DELETE
  …/acceso`, que apaga `accesos.activo` en el D1 (antes no existía: la
  bandera `portal_activo` sola no cerraba nada). **Cambiar el PIN** se hace
  aquí mismo (mismo POST) en vez de mandar una liga, porque el PIN lo guarda
  la API y no un proveedor. Reactivar pide PIN siempre.
- Lo que la suite no tiene y se acepta sin guardar: `negocios.descripcion`,
  `cuentas.numero`, `opex.descripcion`, los nombres denormalizados.
- La API ganó tres cosas para esto (PR #34): `DELETE …/acceso`, `409 en_uso`
  (antes `500 falla_interna` por la llave foránea) y `DELETE /admin/orgs/:o`
  **solo fuera de producción**, con el que se reinició y resembró `demo`
  después de que la medición de las llaves foráneas la ensuciara.

**Cómo se midió:** `pruebas/escritura-api.spec.ts` en una org propia de
staging (`prueba-escritura`, se crea al empezar y se reinicia al terminar;
`demo` no se toca). Crea negocio, cuentas, cliente, proveedor y proyecto con
partida; un ingreso al producto y un egreso al proveedor dejan cobrado 2,000,
pagado 700.25, disponible 1,299.75, partida parcial, Banco 12,000.50 y Caja
−700.25; editar cambia nombre, productos por id, partida a pagada, precio
7,500 = Σ ítems; quitar un producto lo cancela; el portal: entra con PIN y
ve `/peek` (200), PIN nuevo (viejo 401, nuevo 200), desactivar (`/peek`
403), reactivar (200); opex; borrar un movimiento recalcula; borrar proyecto
con movimientos truena y sin ellos se va. **15 de 15** más los 14 de
lectura, `tsc` limpio, `next build` completo. Los dos archivos corren uno a
la vez (`fileParallelism: false`): entran con el mismo correo y el segundo
código invalidaba al primero.

**Hallazgo para la fase 5 (corte):** el importador de la API deja en
`precio_venta = 0` cualquier proyecto que venga **sin productos**, porque el
precio es un caché que sale de los ítems y no crea ninguno. `forespot` tiene
proyectos así (la medición de la fase 0 contó 0 productos). El cuadre no lo
vio porque `precio_venta` no está entre sus llaves. Lo razonable es que el
importador aplique la misma regla 1 de arriba (un ítem con el nombre del
proyecto y el precio) y que el cuadre compare `proyectos.precio_venta`. No
se hizo aquí: es cambio del importador y va con aviso previo.

**No verificado:** las pantallas en un navegador con `FUENTE=api` (todo se
midió por los módulos de `lib/`, que es lo que las pantallas llaman). Que
`admin` de la suite deba escribir como `owner` en dash101 es decisión de
Mike.

---

## Decisiones de Mike del 11-sep (noche), una por una

| Decisión | Qué eligió | Estado |
| --- | --- | --- |
| Importador: proyecto sin productos | **Regla del producto único** | Hecho: suite101-api #36, cuadre en dash101 #16 |
| Login con la API | **También Google** | API lista (#37: boleto y `/auth/canje`); app lista (este PR); faltan las credenciales de Google, que pone Mike (guía en el chat) |
| Roles: `admin` de la suite en dash101 | **admin = propietario** | Queda como está |
| Regla del wall por entrega | **A los siete repositorios** | Hecho: OPERAR.md §5.6 ×7, copias idénticas |
| Ver las pantallas con la API | **Deploy preview en Netlify**, variables puestas por mí con el conector | Hecho: dash101 #15; preview `deploy-preview-15--conta-master.netlify.app`, `/s101/salud` contesta staging |
| PAT viejo | **Dejarlo vivo por ahora** | Sin fecha; no se vuelve a preguntar hasta que Mike lo saque |

**Google, cómo queda armado:** el navegador va a `/s101/auth/google?volver_a=<app>/login`;
Google regresa al Worker; el Worker abre la sesión, deja un boleto de un
minuto y un solo uso (`tickets` en el D1, migración 0002) y manda al
navegador a la app con `?entrada=`; la app lo canjea por `/s101/auth/canje`
y la cookie queda en su origen. Sin credenciales, `/auth/google` contesta
501 y la pantalla lo dice. Las credenciales entran como secretos del
repositorio `suite101-api` (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) y
`desplegar.yml` las lleva a los dos Workers; un chat nunca las ve.

**Las pruebas contra staging ya no se pisan** (dash101 #16): org por corrida,
entrada con reintento y una corrida a la vez. El 11-sep tres corridas a la
vez compartían una org y se borraban entre sí.

---

## B1 · la conciliación semanal, hecha el 12-sep

Lo pidió Mike el 11-sep; la tarea la dejó el chat de dash101 en Drive
(`suite101/dash101/2026-09-11-tarea-conciliacion-semanal.md`, copiada aquí
como `claude/backlog.md`). Iba **después de la fase 3**, y la fase 3 cerró
anoche. API: `suite101-api` #38, contrato **0.4.0**. Pantalla: este PR.

- **La API** (migración `0003`): `conciliaciones`, `conciliacion_cuentas` y
  `negocios.dia_conciliacion` (0–6, lunes por omisión). `POST
  /orgs/:o/conciliaciones` calcula el saldo registrado de cada cuenta al
  corte, guarda la diferencia contra el real y crea los ajustes dentro de
  `transactionSync`. `GET …/conciliaciones/estadistica` da por corte, por
  cuenta y acumulado. Las dos tablas son append-only.
- **El ajuste** es un movimiento con `categoria = 'ajuste_conciliacion'`, sin
  proyecto y con contraparte «Sin identificar»: por eso no mueve `cobrado`,
  `pagado_prov` ni el compromiso de ningún proyecto.
- **La pantalla** `/conciliacion`: aviso cuando toca, la lista de cuentas con
  el registrado, el hueco para el real y la diferencia en vivo, el selector
  del día, y abajo lo que se ha escapado por semana y por cuenta. En
  `/movimientos`, el ajuste sale marcado «sin identificar» y **fuera** de los
  totales de ingresos y gastos del mes, en su propio renglón.
- **Las cinco decisiones de Mike quedaron tal cual**: dash101 refleja la
  realidad; la diferencia queda registrada; el día se configura (lunes por
  omisión); concilian owner y admin, comprobado en el servidor; y se
  concilian todas las cuentas de una vez (si falta una, la API rechaza el
  corte entero y no escribe nada).
- Si se saltó el día, sigue pendiente: `tocaConciliar` mira desde la última
  vez que cayó el día configurado, no sólo hoy.

**Cómo se midió.** En la API: `pruebas/migracion-0003.py` con sqlite3 (ninguna
tabla pierde filas, las cuatro sumas de dinero idénticas al centavo,
`foreign_key_check` limpio, aplicarla dos veces truena) y ocho pruebas en
workerd; 113 de 113. En dash101: `pruebas/conciliacion-api.spec.ts` contra una
org propia de staging, por los módulos de `lib/`, en pesos: banco 345,000
registrado contra 344,200 real da ajuste de 800 y deja la cuenta en 344,200;
la caja cuadra y no recibe ajuste; la tarjeta queda en −30,500; la cuenta con
300 de más recibe ingreso; la segunda semana mide 200 y el acumulado da 1,200
(faltante 1,500, sobrante 300); un gasto capturado después con fecha vieja no
cambia el corte pasado; y un corte al que le falta una cuenta no escribe nada.
**38 de 38** con las de lectura y escritura, `tsc` limpio, `next build`
completo.

**No verificado:** la pantalla en un navegador (se midió por los módulos que
ella llama), y que `transactionSync` deshaga una caída a media escritura.

---

## Fase 4 · dash101 como Worker de Cloudflare, hecha el 12-sep

Cuatro PR el mismo día: #20 (el Worker), #21 (el 500), #22 (leer los errores
del Worker desde el corredor) y #23 (la versión servida). Todo en `main`.

### Las dos direcciones

| | Worker | Habla con | Empresa | Medido |
|---|---|---|---|---|
| staging | `dash101-staging.mike-929.workers.dev` | `suite101-api-staging` | `demo` | 17 de 17 |
| producción | `dash101.mike-929.workers.dev` | `suite101-api` | **`forespot`** | 13 de 13 |

**El corte ya se hizo, el 16-sep-2026.** La app de verdad es el Worker, y
`conta-master.netlify.app` ya no la sirve: manda al Worker con un 302 y
publica una carpeta de dos archivos sin una sola llave. Netlify no se apagó
—eso es de Mike y es irreversible (D3)—, dejó de construir.

Mike decidió **arrancar limpio, sin mudar lo viejo**: la contabilidad que
vive en Firestore se queda ahí, alcanzable desde la consola de Firebase y ya
no por internet. En la suite, `forespot` empieza vacía; la app aguanta ese
vacío (enseña «Sin negocio activo» y tiene pantalla para crear el primero).

Hasta el 16-sep esto decía «Netlify sigue vivo, hasta el corte la app de
verdad es `conta-master.netlify.app` contra Firestore», y era cierto: se
construía sin `NEXT_PUBLIC_FUENTE` y ése era el valor por omisión. Ahora el
valor por omisión es `api`, así que ese olvido ya no manda a nadie a
Firebase. Producción apunta a `forespot` por **decisión de Mike del 12-sep**,
tomada con la consecuencia enfrente: entonces eran dos direcciones sirviendo
la misma empresa contra dos bases distintas, y lo que se capturara en una no
aparecía en la otra. Con el corte ya es una sola. Está escrito en la cabecera de
`.github/workflows/publicar.yml`; la variable `ORG_PRODUCCION` del
repositorio lo cambia sin tocar código.

### Cómo está armado

- **OpenNext para Cloudflare**, no exportación estática: siete rutas `[id]`
  con identificadores que salen de la base. Un sitio estático las habría
  dejado en 404 o habría obligado a `?id=`, que rompe las direcciones
  guardadas. `open-next.config.ts` es la configuración mínima.
- `worker/index.ts` reparte: `/s101/*` va a la API por **service binding**
  (`env.API`), de Worker a Worker sin salir a internet, con `X-App: dash101`
  puesto por el Worker —y sobrescrito si la app manda otro—. Lo demás lo
  atiende el Worker que genera OpenNext. `pruebas/worker.spec.ts` mide el
  reparto con un doble (6 pruebas, entre ellas que `/s101cosas` NO se
  desvía).
- `wrangler.toml` con los dos entornos. `EN_WORKER=1` en la construcción
  apaga el `rewrite` de `/s101` en `next.config.ts`: sin eso, si el Worker
  dejara de reconocer el prefijo, producción le hablaría a STAGING en
  silencio.
- `worker/open-next.d.ts` declara lo que OpenNext genera, y
  `tsconfig.worker.json` tiene `allowJs` apagado: `npm run tipos:worker` da
  lo mismo con `.open-next/` presente o borrado (se midió de las dos
  maneras).
- `scripts/medir.mjs` corre en el corredor (el chat no alcanza
  `workers.dev`): portada, fuentes, una ruta `[id]`, `/s101/salud` y a QUÉ
  API va, y en staging entra y comprueba la galleta en el origen de dash101,
  `/s101/yo`, que `X-App` se sobrescribe y las cifras de la demo. En
  producción **no entra y no escribe**: ahí hay dinero real.

### Lo que salió mal y qué se aprendió

1. **500 en todas las pantallas (PR #21).** `firebase/firestore` publica una
   construcción de Node que trae protobufjs, y protobufjs fabrica funciones
   con `new Function` al cargar el módulo; un Worker no lo permite. Era
   código que nunca se ejecuta con `FUENTE=api` y tiraba la página por
   existir. Arreglo en `next.config.ts` (`FIREBASE_NAVEGADOR`): apuntar
   Firebase a su construcción de navegador **sólo en el paquete del
   servidor del Worker**, y en **los dos niveles** (`firebase/*` y
   `@firebase/*`), porque el primero es un envoltorio de una línea sobre el
   segundo. El flujo lo comprueba con un `grep` antes de publicar.
2. **Cuatro «fallas» que eran del medidor**, no del Worker: no desenvolvía
   `{ok, data}` (`suite101-api/src/http.ts`). Corregido en el mismo PR.
3. **Un 500 que se fue solo** entre la segunda y la tercera publicación, sin
   tocar la app. Lo más probable: el corredor medía a los 10 s y el borde
   de Cloudflare todavía servía la versión anterior. Por eso PR #23: la app
   escribe `<meta name="dash101-version">` con el commit de la
   construcción, y el medidor espera hasta verlo (hasta 12 × 5 s) y apunta
   cuántos intentos costó. Un borde con la versión vieja ya no puede pasar
   por verde. Medido en la publicación de `3cc5bf8c`: las dos direcciones
   sirvieron esa versión al **primer intento**.
4. **Cuando algo contesta 500, el error vive en los logs del Worker**, a
   los que el chat no llega. PR #22: si la medición de staging falla, el
   flujo escucha con `wrangler tail`, vuelve a pedir la portada y pega las
   excepciones al comentario del commit. No hizo falta esta vez; queda para
   la próxima.

### Lo que NO está medido

- Las pantallas **en un navegador** contra el Worker: el corredor mide HTML
  y JSON, no clics. Se hace igual que con roster101 (Playwright contra la
  dirección de staging), y es lo primero que conviene antes del corte.
- Que la empresa `forespot` tenga a dash101 encendida en la API de
  producción: el medidor no entra ahí a propósito. Se sabe que la API
  contesta `401 sin_sesion` por el Worker, nada más.

## Lo que sigue

Por orden del coordinador (muro `2026-09-12-0240`): **T4 peek101**
(`peek101-arranque.md` en Drive, id `1xs_um3hElgthYpT93pHhzuNze9wImkh2`),
**T5 quote101** (`quote101-arranque.md`, `1dJXYuiYybnCB7kGEqE7RU9BJPn5JgTA9`),
T6 material de venta. **Fase 5, el corte**, la decide Mike.
