# Revisión AHP-003: hallazgos, reproducción, corrección y regresión

Rama `claude/ahp-002-plataforma`, desde la entrega b35c8a8. Los puntos de restauración `claude/restauracion-ahp-000-estado-inicial` y `claude/restauracion-ahp-002-v0.1` no se tocaron. No hubo merge a `main` ni reescritura de historial.

**Cómo se reprodujo cada hallazgo, según la columna «Reproducción antes»:**
- **Prueba que fallaba:** se escribió la prueba primero, falló con el código anterior y pasa después de corregir.
- **Evidencia guardada:** salida o captura previa conservada en el repositorio.
- **Estático:** el hallazgo venía del análisis del código hecho por la directiva. Se confirmó leyendo el código y la corrección se cubre con una prueba nueva, pero **no** se guardó una ejecución fallida previa. Se indica así para no aparentar más evidencia de la que hay.

Fecha de esta revisión: 08-12-2026.

## A. Seguridad de datos (§2)

| N.º | Hallazgo | Reproducción antes | Corrección | Commit | Regresión | Resultado |
|---|---|---|---|---|---|---|
| H-01 | `db:reset` podía hacer DROP SCHEMA en cualquier base con nombre compatible con el patrón (incluida `al_horno`), sin comprobar host, ambiente ni confirmación | Estático: patrón de nombre en `scripts/migrar.ts` | `guardia-bd`: exige ambiente desechable explícito, host local, base marcada como desechable y `--confirmar=<nombre exacto>`. Rol de migración separado del rol de la aplicación. | 2348787 | `tests/int/guardia-bd.test.ts`, 5 pruebas: sin indicador, base sin marca, nombre operativo y rol sin DDL. En cada caso **se comprueba que las tablas siguen ahí**. | Corregido |
| H-02 | Las pruebas E2E escribían en la base de desarrollo | Estático, reconocido en `resultados-pruebas.md` de AHP-002 | Servidor E2E propio (puerto 3100) contra `al_horno_e2e`, con la misma guardia | 2348787 | La suite de Playwright corre aislada | Corregido |
| H-03 | Accesos de demostración y simuladores podían quedar visibles fuera de un entorno local | Estático | Se cierran fuera de `local`, `demo` y `e2e`. Un ambiente ausente o desconocido se trata como producción. | 2348787 | `scripts/ensayo-configuracion.ts`, casos 1 y 2, sobre la compilación de producción | Corregido |
| H-04 | Sesiones en equipos compartidos: faltaban inactividad por rol, bloqueo rápido, revocación con SSE abierto y reautenticación | Estático | Política por rol, revocación inmediata (también del SSE abierto), contraseña reciente para acciones sensibles y límite de intentos | 2348787 | `tests/int/sesiones.test.ts`, 9 pruebas | Corregido |
| H-05 | Se confiaba en `X-Forwarded-For` sin un proxy declarado | Estático | Solo se acepta con proxies declarados, y se toma la entrada que añadió el proxy propio | 2348787 | 2 pruebas en `sesiones.test.ts` | Corregido |
| H-06 | `escaneo-seguridad.ts` reportaba cero hallazgos cuando `npm audit` fallaba sin JSON | **Evidencia guardada**: con el registro inaccesible, la compuerta queda ahora «BLOQUEADA: falta evidencia» (`resultados/ahp003/escaneo-compuerta-sin-evidencia.json`), donde antes daba 0 | Distingue «no ejecutado» de «cero». Revisa el contenido del historial y no solo los nombres de archivo. Se añadió Semgrep. Los falsos positivos se justifican en `seguridad/falsos-positivos.json`. | a45e505 | Escaneo final: `resultados/ahp003/escaneo-seguridad-final.txt` (compuerta superada, 0 críticos, 0 altos y 0 medios) | Corregido |
| H-07 | La restauración se verificaba por conteo de filas y no por contenido. El cifrado GCM no validaba la etiqueta completa. | Estático | MD5 por tabla del contenido restaurado. Etiqueta GCM de 16 bytes obligatoria. | c62dc07, a45e505 | `resultados/ahp003/respaldo-simulacro-final.txt`: 48 de 48 tablas idénticas, alteración y llave incorrecta detectadas, destino indebido bloqueado | Corregido |
| H-08 | Semgrep (medio): `Math.random` en `scripts/capturas.ts` | Prueba que fallaba: la compuerta marcaba 1 medio | `randomUUID()`, en lugar de justificarlo como falso positivo | 4d02bb4 | Escaneo final con 0 medios | Corregido |

## B. Finanzas (§3)

| N.º | Hallazgo | Reproducción antes | Corrección | Commit | Regresión | Resultado |
|---|---|---|---|---|---|---|
| H-09 | Los indicadores contaban como venta pedidos no confirmados o no pagados, incluida una reserva de WhatsApp. Margen sobre el total con IVA. Comisión pendiente sumada como 0. La liquidación restaba el aporte de la plataforma. La conciliación bancaria podía duplicarse. El CSV no estaba saneado. | **Prueba que fallaba**: 10 de 10 en `tests/int/finanzas.test.ts` contra el código anterior (`resultados/ahp003/finanzas-antes-de-corregir.txt`) | Venta realizada = pedido finalizado. Base neta e IVA con el mismo motor que la factura. Comisión real, estimada o faltante, con resultado «incompleto» o «no calculable». Liquidación según el reporte. Conciliación única por movimiento. CSV neutralizado contra fórmulas. | 35b54e7 | 10 de 10 pasan (`finanzas-despues-de-corregir.txt`) | Corregido |

## C. Facturación y normativa (§4)

| N.º | Hallazgo | Reproducción antes | Corrección | Commit | Regresión | Resultado |
|---|---|---|---|---|---|---|
| H-10a | `modeloRide` reconstruía el RIDE histórico con la configuración actual del emisor | Estático | Fotografía del emisor al emitir. Los comprobantes antiguos toman el emisor del XML firmado. | e8fdafe | `fiscal.test.ts`: «cambiar la configuración tributaria después de emitir no altera el RIDE histórico» | Corregido |
| H-10b | Un comprobante simulado podía parecer fiscalmente válido. El XML, el importe y la marca de simulación se podían reescribir. | Estático | Estado `autorizado_simulado`, separado de la autorización real. Disparadores de inmutabilidad (migración 004). Bloqueo de transmisión real en cada intento, salvo con todas las autorizaciones explícitas. | e8fdafe | 5 pruebas en `fiscal.test.ts`, incluida una sin tráfico de red | Corregido |
| H-10c | Normativa: límite de consumidor final y nota de crédito | Verificado contra las fuentes oficiales citadas | Hasta USD 50,00 exactos se admite consumidor final; con USD 50,01 se exige identificar al comprador. No hay nota de crédito a consumidor final. Leyenda «Sin validez tributaria» en el ticket. | 58195c2 | 2 pruebas en `fiscal.test.ts`. Detalle y fuentes en `fiscal/normativa-sri-2026.md`. | Corregido. El texto oficial del art. 19 debe revisarse con la asesoría. |
| — | Nota de crédito a consumidor final ya permitida | **No confirmado**: ya estaba bloqueada antes de AHP-003. Se añadió la prueba. | — | 58195c2 | Prueba de nota de crédito | Sin cambio de código |

## D. Operación, concurrencia y conectividad (§5)

| N.º | Hallazgo | Reproducción antes | Corrección | Commit | Regresión | Resultado |
|---|---|---|---|---|---|---|
| H-11 | Dos envíos **simultáneos** con la misma clave de idempotencia: el segundo recibía 409. No había duplicado, pero el POS mostraba un error falso. | **Prueba que fallaba**: la de integración «dos envíos SIMULTÁNEOS» y la prueba de carga (8 cajas con doble envío) | `transaccion()` reintenta la violación única de `clave_idempotencia` y devuelve el pedido original | 045c61c | `tests/int/pedidos.test.ts`. Carga de 120 s (`qa-ahp003/carga.json`): 0 duplicados, 0 stock negativo, 0 errores 5xx. | Corregido |
| H-12 | Corte de red sin cierre TCP: la cocina seguía diciendo «Conectado en vivo» y no se ponía al día al volver | **Prueba que fallaba**: `tests/e2e/conectividad.spec.ts` | Latido SSE como evento cada 20 s, vigilancia de 45 s, eventos `online` y `offline`, recarga al reconectar y reintento si el flujo queda cerrado | 045c61c | `conectividad.spec.ts`: «Sin conexión: reconectando», luego el pedido aparece en menos de 5 s | Corregido |
| H-13 | Ensayo de configuración: al matar `npx` quedaba un `next-server` huérfano en el puerto y los casos siguientes medían el servidor anterior (herramienta de prueba, no la aplicación) | Observado: los resultados no cambiaban entre casos | Grupo de procesos separado, espera de salida y guardia de puerto ocupado | 4d02bb4 | `resultados/ahp003/ensayo-configuracion.txt`: 5 de 5 correctos | Corregido |

## E. Interfaz y accesibilidad (§7 y §13)

| N.º | Hallazgo | Reproducción antes | Corrección | Commit | Regresión | Resultado |
|---|---|---|---|---|---|---|
| H-14 | El Tracker avanzaba la ilustración con el tiempo estimado (progreso ficticio) | Captura «antes» | La ilustración refleja solo los estados del servidor | 4f005c2 | `seguridad.test.ts`: «informa transcurrido, hora estimada y retraso sin cambiar el estado» | Corregido |
| H-15 | El ingreso mostraba la contraseña de los accesos locales | Captura «antes» (`capturas-ahp003/antes`) | Sin contraseña visible. Fuera de local no hay accesos de demostración. | 4f005c2 | Ensayo de configuración, casos 1 y 2 | Corregido |
| H-16 | El retraso en cocina se indicaba solo con color | Captura «antes» | Texto e icono además del color | 4f005c2 | axe sin violaciones graves | Corregido |
| H-17 | «−$0,00» y signo inconsistente en importes que restan | Captura y prueba unitaria | Formateador `menos()` | 2ae1783 | `tests/unit/formato.test.ts` | Corregido |
| H-18 | Etiquetas del Tracker superpuestas a 360 y 390 px con 6 o más estaciones | Capturas de teléfono | Dos alturas alternas | 2ae1783 | Capturas «después» | Corregido |
| H-19 | En el KDS, el botón «Al horno» se partía en dos líneas | Captura de tablet | `whitespace-nowrap` en el botón grande | 2ae1783 | Capturas | Corregido |
| H-20 | `scrollable-region-focusable` (grave) en Recetas y Auditoría | **Prueba que fallaba**: axe en `calidad.spec.ts` | Las tablas desplazables tienen foco y nombre de región | 3099592 | axe: 126 pantallas, 0 graves y 0 críticas (`qa-ahp003/axe-desborde.json`) | Corregido |
| H-21 | Desborde horizontal en el POS a 1024, Finanzas a 1024 y 768, Canales a 768 y Panel a 360 | **Prueba que fallaba**: medición de desborde en `calidad.spec.ts` | Pestañas con tope de ancho, columna del POS y gráfico por hora | 3099592 | 0 desbordes en 126 pantallas | Corregido |
| H-22 | Diálogo: un Escape inmediato y luego Enter perdía el Enter y el foco quedaba en `body` | **Prueba que fallaba**: script de teclado y luego `calidad.spec.ts` | Cierre síncrono y foco devuelto al control que abrió el diálogo | 3099592 | Prueba «solo con teclado» | Corregido |
| H-23 | El margen se mostraba como «72.4 %» (punto decimal) y el tiempo de cocina como «0 min» | Captura «después» de la primera ronda | `pct()` con coma decimal y `minutos()` con «< 1 min» (la primera versión, «menos de 1 min», se partía en dos líneas en la cifra grande del panel; vista en la captura y corregida) | f843cdd y siguiente | `formato.test.ts` | Corregido |
| — | Encabezado de la ficha con nombre «#» | **No confirmado**: era la sugerencia de localizador de Playwright, no un hallazgo de accesibilidad. axe no lo reporta. | — | — | — | Sin cambio |

## F. Correcciones a afirmaciones previas

- **«Lint limpio»** (dicho en una entrega anterior) **era incorrecto**: el proyecto no tiene script de lint ni configuración de ESLint. La verificación estática real es `tsc --noEmit` (estricto) más Semgrep. Agregar ESLint queda como pendiente de bajo riesgo.
- **gitleaks no se ejecutó**: la descarga del binario fue denegada en el entorno. Se usó Semgrep más el escaneo propio de secretos y del historial por contenido.
- **Firefox y WebKit no se probaron**: el entorno solo trae Chromium y prohíbe instalar otros navegadores. Los tamaños de tablet y teléfono son **emulación**, no dispositivos físicos.

## H. Hallazgos de AHP-003.1 (previsualización)

| N.º | Hallazgo | Reproducción antes | Corrección | Commit | Regresión | Resultado |
|---|---|---|---|---|---|---|
| H-24 | `previsualizacion-y-hosting.md` decía que `X-Robots-Tag: noindex` «ya estaba incluido», pero solo existía la meta robots: las respuestas no HTML y `robots.txt` no protegían | Lectura del código (`next.config.ts` sin el encabezado; no existía `robots.txt`) | Encabezado `X-Robots-Tag` en todas las respuestas, `robots.txt` con `Disallow: /` y HSTS en producción | 6c43285 | `tests/unit/previsualizacion.test.ts` y verificador (3 comprobaciones de indexación) | Corregido |
| H-25 | Al **reiniciar** la previsualización, `ALTER ROLE ahp_app … nocreatedb nocreaterole` fallaba por permisos y el arranque volvía **en silencio** a un solo rol: el servidor web pasaba a conectarse como dueño del esquema | **Ensayo**: tras el segundo arranque, `pg_stat_activity` mostró `dueno_previa` en lugar de `ahp_app` | Al reiniciar solo se renueva la contraseña. Si el rol ya existía y no se puede usar, el arranque se detiene en vez de degradarse. | 6c43285 | Tercer arranque: conexión como `ahp_app`. Dueño sin CREATEROLE: un solo rol, avisado en el registro. | Corregido |

## G. Pendiente de validación humana

La aprobación técnica **no** es aprobación visual. La revisión del diseño queda a cargo de Eloísa y Presidencia, con `docs/capturas-ahp003/comparacion.md`, el recorrido privado y DESIGN.md. La propietaria valida la marca y la operación. El sistema **no** está listo para producción. Ver `riesgos-y-pendientes.md`.
