# Directiva AHP-004: consolidación operativa y preparación comercial

Informe de ejecución (09-12-2026). **Gasto: USD 0.**

- **Ramas e historial:** no se tocó `main` (sigue en 5f2edb8), no se reescribió historial ni se hizo force push.
- **Integraciones y datos:** no se activó ninguna integración, no se emitió nada al SRI y no se usaron datos personales reales.
- **Previsualización de Render:** **no** se redesplegó; sigue con la versión de AHP-003.1 hasta que Dirección autorice (§11).

La plataforma **no** está lista para producción. Esta entrega la deja lista para una demostración con datos ficticios y para recibir los datos reales de la propietaria.

## Resumen

| Punto | Estado |
|---|---|
| §1 Revisión de directivas e informes de riesgo | **Cumplido.** Se revisaron AHP-001 a AHP-003.1 y los riesgos abiertos. Se encontró y corrigió **H-26** (ver §1). |
| §2 Identidad Fuego & Masa | **Cumplido.** Las pantallas nuevas usan los mismos componentes y tokens. No se simplificó ni se sustituyó ningún componente aprobado. |
| §3 Edición controlada de pedidos | **Cumplido y probado.** |
| §4 Devoluciones y reembolsos | **Cumplido y probado.** Facturación electrónica en simulación. |
| §5 Caja | **Cumplido y probado.** |
| §6 Reportes | **Cumplido y probado.** 18 reportes, exportación Excel, PDF y CSV. |
| §7 Inteligencia financiera | **Cumplido.** Utilidades rotuladas como estimadas. |
| §8 Plantillas e importación | **Cumplido y probado.** Siete tipos de datos. Formas de pago y datos tributarios se configuran en pantalla con una lista de verificación (ver §8). |
| §9 Guion de demostración | **Cumplido.** `docs/guion-demostracion.md` y `scripts/escenario-demo.ts`. |
| §10 Verificación en Render | **Parcial.** Las 12 comprobaciones públicas pasan. La parte autenticada necesita `AHP_CLAVE_PRUEBA` (ver §10). |
| §11 Antes de modificar | **Cumplido.** Punto de restauración previo, migración no destructiva y pruebas antes de cada commit. |
| §12 Evaluación de reutilización | **Cumplido.** `docs/reutilizacion-tribuxify.md`. |
| §13 Presupuesto | **USD 0.** Nada contratado, comprado ni activado. |
| §14 Entregables | Ver la tabla de §14. |

---

## §1. Revisión y hallazgo H-26

| N.º | Hallazgo | Reproducción antes | Corrección | Regresión | Resultado |
|---|---|---|---|---|---|
| H-26 | Un pedido de WhatsApp cuya reserva de insumos había vencido y cuya transferencia se verificaba **después** emitía la comanda **sin consumir insumos**: el inventario quedaba más alto de lo real. | Prueba `ahp004.test.ts` «H-26»: consumo de queso 0 en vez de 150 g. | Al emitir la comanda de un pedido sin reserva vigente se consume directamente lo que pide la receta, sin dejar reservado inflado. | La misma prueba: consume 150 g, la existencia baja 150 g y el reservado no cambia. | Corregido en 81366bb |

Riesgos de AHP-003 que siguen abiertos (sin cambio en esta directiva): validación del hardware de impresión en el local, firma electrónica real y verificación del RUC, aprobación visual de la identidad provisional, y contratos de WhatsApp Business y de las plataformas.

## §3. Edición controlada de pedidos

- **Cuándo se puede:** mientras el pedido está recibido, por pagar, confirmado, en preparación o en horno.
- **Cuándo no:** si ya está listo, despachado o finalizado; si ya tiene factura (se corrige con devolución y nota de crédito); si tiene devoluciones; o si es de una plataforma.
- **Historial:** cada cambio crea una versión inmutable en `pedido_versiones` con motivo, usuario, total anterior y nuevo, y diferencias. El registro original no se borra.
- **Totales e insumos:** se recotiza. Si la comanda ya salió, se consume solo lo agregado y lo retirado va a merma o se recupera. Si no salió, se ajusta la reserva.
- **Aviso a cocina:** se imprime un aviso de cambio y el KDS muestra «Pedido modificado» con «+ Agregar», «− Retirar» o «~ Cambiar». «Listo» queda bloqueado en la API hasta «Enterado».
- **Cobro de la diferencia:** se cobra la diferencia; si hay saldo a favor, se devuelve con contraseña y permiso `caja.reembolsar`.
- **Pruebas:** `tests/int/ahp004.test.ts` cubre edición antes de comanda, edición en cocina (impresión y kardex), «Enterado», saldo a favor con idempotencia y bloqueo en pedidos finalizados.

## §4. Devoluciones y reembolsos

- **Devoluciones parciales y totales:** por producto y cantidad, con motivo de al menos 5 caracteres, solo sobre pedidos finalizados. La devolución total incluye el envío.
- **Insumos:** **no** regresan automáticamente al inventario. Por defecto van a merma, valorada al costo consumido. Recuperarlos exige permiso de inventario y queda en el kardex.
- **Tope del reembolso:** el reembolso nunca supera el valor devuelto ni lo cobrado neto. Esto se aplica en el servicio y, además, con disparadores en la base, de modo que un doble envío o un error de código no lo burlan. Una clave de idempotencia evita duplicados.
- **Autorización:** por encima de $15,00 (configurable) la autoriza administración o la propietaria. Caja no reembolsa reversos de pagos.
- **Fiscal (simulado):** nota de crédito parcial **simulada** para comprador identificado; tratamiento interno para consumidor final. Las plataformas se reembolsan en la plataforma.
- **Finanzas:** la devolución resta de la venta del período. Las mermas por devolución o por modificación se muestran aparte y no se descuentan dos veces.
- **Pruebas:** devolución parcial con topes y disparador, reverso previo, autorización, recuperación, nota de crédito frente a tratamiento interno, y cuadre en finanzas.

## §5. Caja

- **Conciliación:** por forma de pago (cobrado, reembolsado, neto, operaciones) y por usuario.
- **Lo que no es ingreso efectivo:** las transferencias por verificar se muestran aparte y no suman al cobrado. Los pagos anulados y los pedidos con pago mixto también se listan aparte, para revisarlos.
- **Cierre:** conteo por denominaciones (de $100 a 1 centavo) que debe sumar lo declarado y lote de tarjeta. Una diferencia exige observaciones. El arqueo queda guardado (`turnos_caja.arqueo`) e impreso.
- **Corrección de paso:** `cobrar` usaba lo cobrado **bruto**, lo que impedía cobrar tras un reembolso de saldo a favor. Ahora usa el saldo **neto** (`pedido_saldos`).

## §6-§7. Reportes e inteligencia financiera

- **Catálogo:** 18 reportes (ventas por período, producto y canal; rentabilidad por producto y canal; costo de recetas; estado de resultados; consumo de insumos; inventario; kardex; mermas; compras; cuentas por pagar; arqueos; cobros por forma de pago; comisiones; devoluciones; tiempos de cocina).
- **Filtros:** período, canal, modalidad, producto, categoría, usuario y forma de pago, solo donde aplican. Si un filtro no aplica, el reporte lo dice en lugar de ignorarlo en silencio.
- **Datos:** todo sale de la base. Si faltan costos o comisiones, el reporte se marca «Faltan datos» o «Incluye estimaciones» y nunca rellena con ceros.
- **Exportación:** Excel (`.xlsx` propio, sin fórmulas ejecutables), PDF A4 y CSV, con filtros, fecha, responsable, la banda DEMOSTRACIÓN y paginación. Cada exportación queda en la bitácora.
- **Estado de resultados:** cada línea indica su fuente (Registrado, Estimado o Incompleto), con la nota de que **no es un resultado contable**.
- **Pruebas:** `tests/int/reportes.test.ts` (4): los 18 se generan, las ventas cuadran con los pedidos finalizados y los filtros se aplican, el estado de resultados es honesto, y los tres formatos se exportan y se vuelven a leer.

## §8. Plantillas e importación

- **Tipos:** insumos (con costo), inventario inicial (lotes y caducidad), menú y precios (categorías incluidas), recetas (entran como **borrador**), proveedores, comisiones de plataformas y usuarios (contraseña temporal mostrada una vez y cambio obligatorio).
- **Plantillas:** Excel con hoja de instrucciones y hoja de datos con listas desplegables, y CSV. Están en `docs/plantillas/carga/` y se descargan desde la pantalla «Carga de datos». En el ambiente del negocio la plantilla sale **sin** fila de ejemplo.
- **Vista previa:** fila por fila (crear, actualizar, sin cambios, error), duplicados dentro del archivo y contra la base, y problemas generales. No escribe nada.
- **Confirmación:** usa la huella SHA-256 del mismo archivo revisado, pide contraseña, se aplica en una sola transacción y el mismo archivo no se repite. Queda registro en `importaciones` (inmutable) y en la bitácora; las contraseñas temporales no se guardan allí.
- **Regla de origen:** en la demostración solo se acepta origen «demo» y en el negocio solo «propietaria», sin mezclas. En la demostración, los usuarios solo pueden tener correos ficticios (.test, .example o .invalid).
- **No cubierto por archivo, y por qué:**
  - **Formas de pago y bancos:** son pocos datos y sensibles, así que se configuran en pantalla.
  - **Datos tributarios:** RUC, establecimiento y punto de emisión deben verificarse contra el RUC antes de usarse.
  - La lista «Antes de operar» de la pantalla muestra si faltan.
- **Pruebas:** `tests/int/importacion.test.ts` (9). Además, una prueba en el navegador con un archivo con errores y otro correcto, y la lectura de un `.xlsx` guardado por otro programa (openpyxl).

## §9. Demostración

- **Guion:** `docs/guion-demostracion.md` sigue los 12 pasos de la directiva, con qué mirar en cada uno y qué hacer si algo falla.
- **Escenario:** `scripts/escenario-demo.ts` es una herramienta de línea de comandos. **Solo agrega** datos ficticios a través de la API y no reinicia ni borra nada. No hay botón ni enlace público de reinicio.
- **Compuertas del escenario:** exige `AHP_ESCENARIO_DEMO=si`, que el servidor se declare ambiente de demostración y las cuentas ficticias. Se ejecutó en local con éxito.

## §10. Verificación en Render

- **Público (sin contraseña), 09-12-2026:** **12 de 12 correctas** en `https://al-horno-previa-mnnp.onrender.com`. Se comprobó `noindex` en todas las respuestas, CSP con nonce, `robots.txt`, HSTS, redirección http→https (301), webhooks desactivados (423), API sin sesión (401), que la contraseña del manual no sirve allí y que el ingreso no muestra accesos de demostración. El resultado está en `docs/resultados/ahp004/render-publico.json`.
- **Autenticado (6 roles, secciones, circuito en vivo, persistencia):** **no ejecutado**. Necesita la contraseña de las cuentas ficticias de la previsualización. Para no exponerla, debe cargarse como secreto del entorno de esta sesión (`AHP_CLAVE_PRUEBA`) y no pegarse en el chat. Con ella, el mismo verificador corre completo.
- **Diferencias entre local y Render:**
  - Render ejecuta la versión de AHP-003.1, sin las funciones de AHP-004, porque el despliegue es manual y no se autorizó.
  - El plan gratuito se suspende por inactividad: la primera carga tarda.
  - La base de Render es interna y no se puede reiniciar desde la aplicación.

## §11. Seguridad del cambio

- **Punto de restauración previo:** `claude/restauracion-pre-ahp-004` (7d66f88). Al cerrar se crea `claude/restauracion-ahp-004-v0.3`. Se conservan todos los anteriores.
- **Migración 005, no destructiva:** columnas nuevas con valor por defecto, tablas y vista nuevas y una restricción ampliada. No borra ni renombra nada. Respeta la separación de privilegios de PostgreSQL: la aplicación no es dueña del esquema.
- **Nuevos permisos:** `devoluciones.registrar`, `devoluciones.autorizar`, `reportes.ver` y `datos.importar`, validados en el servidor.
- **Reautenticación:** la piden reembolsos, saldo a favor y confirmación de cargas.

## §14. Entregables

| Entregable | Dónde |
|---|---|
| Código | Commits 81366bb (§3-§5), 2bae361 (§6-§7), 528a15a (§8) y el de cierre en `claude/ahp-002-plataforma` |
| Pruebas unitarias e integración | `tests/int/ahp004.test.ts`, `reportes.test.ts`, `importacion.test.ts`. Resultado en la sección «Pruebas ejecutadas» |
| Pruebas de navegador | `tests/e2e/*` con las secciones Reportes y Carga de datos añadidas. Resultado en la sección «Pruebas ejecutadas» |
| Capturas | `docs/capturas/ahp-004/` (cocina con modificación pendiente, caja, reportes y carga de datos, en 1440 y 390 px) |
| Matriz de requisitos | Sección «Matriz AHP-004» de este documento |
| Plantillas | `docs/plantillas/carga/` (7 Excel y 7 CSV) |
| Guion de demostración | `docs/guion-demostracion.md` |
| Manual de operación | `docs/manual.md` §8 |
| Riesgos | Sección «Riesgos» de este documento |
| Consumo de recursos | Sección «Consumo de recursos» de este documento |
| Registro de cambios | Sección «Registro de cambios» de este documento |
| Evaluación de reutilización | `docs/reutilizacion-tribuxify.md` |
| Punto de restauración | `claude/restauracion-ahp-004-v0.3` |

## Matriz AHP-004

Leyenda: **✔** probado automáticamente · **◐** revisado en el navegador · **◑** parcial · **✖** bloqueado.

| § | Requisito | Implementación | Prueba | Estado |
|---|---|---|---|---|
| 3 | Recalcular totales al modificar | `edicion.ts` | ahp004 «edición antes de comanda» | ✔ |
| 3 | Notificar a cocina y bloquear «Listo» | `edicion.ts`, `cocina.tsx`, `avanzarCocina` | ahp004 «en cocina» y «Enterado»; e2e ahp004 | ✔ |
| 3 | Historial de versiones sin borrar el original | `pedido_versiones` (inmutable) | ahp004 | ✔ |
| 3 | Ajustar inventario solo por la diferencia | `edicion.ts` | ahp004 (kardex v2) | ✔ |
| 4 | Devolución parcial y total por producto | `devoluciones.ts` | ahp004 | ✔ |
| 4 | La devolución no reingresa insumos automáticamente | merma por defecto; recuperación con permiso | ahp004 | ✔ |
| 4 | Sin reembolsos duplicados ni mayores a lo pagado | servicio, disparadores e idempotencia | ahp004 (intento directo en la base) | ✔ |
| 4 | Facturación en simulación | nota de crédito simulada | ahp004 | ✔ |
| 5 | Pagos pendientes no cuentan como ingreso | `resumenTurno` | ahp004 §5 | ✔ |
| 5 | Pago mixto, arqueo por denominaciones y lote de tarjeta | `caja.ts`, `caja.tsx` | ahp004 §5 | ✔ |
| 6 | Filtros de período, canal, modalidad, producto, categoría, usuario y forma de pago | `reportes.ts` | reportes.test | ✔ |
| 6 | Exportación Excel y PDF con filtros, fecha, usuario y marca DEMOSTRACIÓN | `exportar-reporte.ts` | reportes.test (lectura de vuelta); e2e ahp004 (descarga) | ✔ |
| 6 | Datos reales de la base, sin indicadores artificiales | consultas directas; estado «Faltan datos» | reportes.test | ✔ |
| 7 | Utilidades no presentadas como contables | `estadoResultados` (fuente por línea) | reportes.test | ✔ |
| 8 | Plantillas Excel y CSV con validaciones e instrucciones | `importacion.ts`, `xlsx.ts` | importacion.test; openpyxl | ✔ |
| 8 | Vista previa, duplicados y confirmación | `importacion.ts`, `/datos` | importacion.test; e2e ahp004 | ✔ |
| 8 | Datos ficticios nunca como definitivos | regla de origen por ambiente | importacion.test | ✔ |
| 8 | Formas de pago y datos tributarios | configuración en pantalla y lista de verificación | — | ◑ (por diseño, no por archivo) |
| 9 | Guion de 12 pasos y escenario coherente | `guion-demostracion.md`, `escenario-demo.ts` | ejecución en desarrollo y en compilación de producción | ◐ |
| 9 | Sin reinicio público | escenario por línea de comandos que solo agrega | revisión | ✔ |
| 10 | Verificador en Render | `verificar-previsualizacion.ts` | 12/12 públicas | ◑ (autenticado bloqueado: falta `AHP_CLAVE_PRUEBA`) |
| 11 | Migraciones no destructivas y punto de restauración | `005_edicion_devoluciones.sql` | suite completa | ✔ |
| 12 | Evaluación de reutilización | `reutilizacion-tribuxify.md` | — | ✔ |

## Pruebas ejecutadas

Todas se ejecutaron el 09-12-2026 en este entorno, sobre el código final.

| Prueba | Resultado | Salida |
|---|---|---|
| Tipos (`tsc --noEmit`) | Sin errores | — |
| Unitarias e integración (vitest) | **119 de 119**, 13 archivos. Incluye `ahp004` (9), `reportes` (4) e `importacion` (9) | `npx vitest run` |
| Navegador (Playwright, suite completa) | **42 de 42** en 8,3 min: circuito por la interfaz en escritorio, tablet y teléfono emulados; matriz de canales y modalidades; permisos; botones por rol; calidad visual y axe en **21 secciones** (incluye Reportes y Carga de datos) en seis tamaños, sin infracciones graves ni desborde | `docs/resultados/ahp004/pruebas-navegador.txt` |
| Navegador AHP-004 (`tests/e2e/ahp004.spec.ts`) | **3 de 3**: aviso de modificación en el KDS con «Listo» bloqueado hasta «Enterado»; descarga de Excel y PDF desde Reportes con el rol consulta; carga de datos con vista previa de errores y confirmación con contraseña | — |
| Escaneo de seguridad | 0 críticos, 0 altos | `npm run seguridad:escaneo` |
| Compilación de producción (`next build`) | Correcta en 11 s | — |
| Escenario de demostración | Correcto contra el servidor de desarrollo y contra la compilación de producción local. En producción los simuladores de plataformas están apagados y el paso se omite con aviso | — |
| Render, comprobaciones públicas | 12 de 12 | `docs/resultados/ahp004/render-publico.json` |
| Render, autenticado | **No ejecutado** (ver §10) | — |

**Correcciones en las pruebas nuevas:** dos ajustes de selector, ambos en la prueba y no en la aplicación. Ninguna prueba existente se debilitó.

1. Un texto de error coincidía también con la ayuda oculta de las columnas.
2. La prueba no esperaba el diálogo de contraseña.

## Consumo de recursos

Medido en este entorno con la compilación de producción (`next start`) y PostgreSQL 16 local. Sirve de orientación; en Render gratuito (512 MB) los valores serán parecidos en memoria y más lentos en CPU.

| Medida | Valor |
|---|---|
| Memoria del servidor en reposo | 131 MB (RSS) |
| Memoria tras cargar el escenario y exportar 6 reportes | 172 MB de pico; 146 MB al terminar |
| Exportación Excel o PDF de un reporte con datos de prueba | 8 a 17 ms; de 2,5 a 15 KB |
| Compilación de producción | 11 s; 16 MB de servidor y 1,2 MB de recursos estáticos |
| Base de desarrollo con el escenario cargado | 13 MB |
| Plantillas de carga (14 archivos) | 60 KB |
| Límites de carga | 550 KB por CSV, 400 KB por Excel, 2000 filas; descompresión acotada contra archivos maliciosos |
| Cambio de código desde el punto de restauración previo | 39 archivos de código, pruebas y scripts; unas 3000 líneas añadidas |

**Gasto:** USD 0. No hay dependencias nuevas: el Excel, el PDF y el lector de .xlsx están escritos sin bibliotecas externas.

## Riesgos

| Riesgo | Efecto | Mitigación | Estado |
|---|---|---|---|
| Datos reales cargados en la demostración por error | Datos de la propietaria en una base de pruebas | La regla de origen rechaza «propietaria» en la demostración; correos solo ficticios | Mitigado |
| Datos ficticios tomados como reales | Menú o costos inventados en operación | Rechazo de «demo» en el negocio; plantillas sin ejemplo allí; banda DEMOSTRACIÓN en reportes | Mitigado |
| Reembolso mayor a lo cobrado | Pérdida de dinero | Tope en servicio y en la base, con idempotencia | Mitigado |
| Devolución que infla inventario | Stock irreal | Merma por defecto; la recuperación exige permiso y queda en el kardex | Mitigado |
| Cocina no ve un cambio | Pizza equivocada | Aviso impreso y en el KDS; «Listo» bloqueado hasta «Enterado» | Mitigado; falta validar con la impresora física |
| Estado de resultados leído como contable | Decisiones sobre cifras estimadas | Fuente por línea y nota explícita | Mitigado; conviene revisión del contador |
| Render sin las funciones de AHP-004 el día de la reunión | La demostración no muestra lo nuevo | Demostración local o despliegue autorizado por Dirección | **Abierto:** decisión de Dirección |
| Verificación autenticada pendiente en Render | Comportamiento en Render no comprobado con roles | Cargar `AHP_CLAVE_PRUEBA` como secreto del entorno | **Abierto** |
| Lector .xlsx propio | Archivos raros de otros programas | Límites de tamaño, prueba con openpyxl; el CSV es la alternativa | Bajo |

## Registro de cambios

- **81366bb (§3-§5):** migración 005; edición con versiones y aviso a cocina; devoluciones y reembolsos con tope; caja reforzada; H-26; corrección del cobro sobre saldo neto.
- **2bae361 (§6-§7):** centro de reportes, exportación Excel/PDF/CSV y estado de resultados con fuentes.
- **528a15a (§8):** plantillas, lector .xlsx, importación con vista previa y pantalla Carga de datos.
- **fb4f3e1:** escenario y guion de demostración, evaluación de reutilización, manual, límite de devolución editable en Configuración y prueba de navegador AHP-004.
- **Cierre:** resultados de pruebas y de consumo en este informe; el escenario omite con aviso las plataformas si los simuladores están apagados.

## Requisitos no completados

| Requisito | Causa | Qué hace falta |
|---|---|---|
| §10 verificación autenticada en Render | Falta la contraseña de las cuentas ficticias de la previsualización en el entorno de la sesión | Que Presidencia o Dirección la cargue como secreto `AHP_CLAVE_PRUEBA` en la configuración del entorno (nunca en el chat) |
| Funciones de AHP-004 en Render | §11 exige autorización de Dirección antes de desplegar | Autorización explícita; después, despliegue manual desde Render y verificación completa |
| §8 formas de pago y datos tributarios por plantilla | Decisión de diseño: son pocos datos, sensibles y requieren verificación contra el RUC | Ninguna, salvo que Dirección prefiera también una plantilla |
| Validación con impresora física y en el local | No hay hardware en este entorno | Prueba en sitio con las dos impresoras |
