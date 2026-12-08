# Resultados de pruebas

## AHP-003: ejecución final (08-12-2026, commit 09ff500, entorno local aislado)

Todas las cifras salen de una ejecución real sobre el mismo commit. Las salidas están en `docs/resultados/ahp003/` y `docs/qa-ahp003/`.

| Verificación | Comando | Resultado | Evidencia |
|---|---|---|---|
| Tipos TypeScript (estricto) | `npx tsc --noEmit` | Sin errores | `final-tipos.txt` |
| Lint | — | **No existe un script de lint ni configuración de ESLint.** La afirmación previa de «lint limpio» era incorrecta (ver `revision-ahp-003.md` §F). | — |
| Unidad e integración (PostgreSQL desechable `al_horno_test`) | `npx vitest run` | **91/91** en 9 archivos: 19 de unidad y 72 de integración | `final-vitest.txt` |
| Navegador (Chromium) | `npx playwright test --trace off` | **42/42**: matriz 25, inventario de botones 6, calidad (axe, desborde, teclado) 4, circuito de interfaz 3, WhatsApp por la interfaz 3, conectividad 1. Tablet y teléfono son **emulados**. | `final-navegador.txt` |
| Accesibilidad y desborde | Incluida en la suite de navegador | 126 pantallas (21 rutas × 6 tamaños): 0 violaciones graves o críticas de WCAG 2.1 A/AA y 0 desbordes horizontales | `qa-ahp003/axe-desborde.json` |
| LCP y CLS de laboratorio | `node scripts/vitales-web.cjs`, sobre la compilación de producción local | 12 mediciones: LCP de 104 a 476 ms y CLS 0, en escritorio y en teléfono emulado con CPU ×4 y 4G | `qa-ahp003/vitales-web.json` |
| Compilación de producción (solo local, **no publicada**) | `AHP_DIST_DIR=.next-prod npx next build` | Compila | `final-compilacion.txt` |
| Ensayo de configuración errónea | `npx tsx scripts/ensayo-configuracion.ts` | 5 de 5 casos correctos, con cierre seguro y recuperación | `ensayo-configuracion.txt` |
| Seguridad | `npm run seguridad:escaneo` | Compuerta superada: 0 críticos, 0 altos y 0 medios (npm audit, Semgrep, secretos e historial por contenido, rutas). gitleaks no está disponible. | `escaneo-seguridad-final.txt` |
| Respaldo cifrado y restauración | `npm run respaldo:simulacro` | 48 de 48 tablas con contenido idéntico (978 filas). Alteración detectada, llave incorrecta rechazada, destino indebido y falta de confirmación bloqueados. | `respaldo-simulacro-final.txt` |
| Carga y concurrencia | `npx tsx scripts/carga.ts` (corrida del commit 045c61c) | 120 s, 40 SSE y 8 cajas con doble envío: 0 duplicados, 0 stock negativo y 0 errores 5xx | `qa-ahp003/carga.json` |
| No transmisión | Pruebas `fiscal` y ensayo de configuración | Sin tráfico al SRI. Los webhooks responden 423 y las integraciones siguen desactivadas. | `final-vitest.txt` |

**No probado en AHP-003:**
- Firefox y WebKit, porque no están disponibles en el entorno.
- Dispositivos físicos, impresoras reales y lector de pantalla real.
- Red real del local.
- Previsualización viva, que requiere una cuenta autorizada.

---

## AHP-002 (histórico)


Cada cifra sale de una ejecución real. Las salidas completas están en `docs/resultados/`.

| Verificación | Comando | Resultado | Evidencia |
|---|---|---|---|
| Tipos TypeScript | `npx tsc --noEmit` | Sin errores | `resultados/compilacion.txt` |
| Compilación de producción (solo local, **no publicada**) | `npm run build` | Compila: 26 páginas generadas, proxy activo | `resultados/compilacion.txt` |
| Unidad + integración PostgreSQL | `npx vitest run` | **30/30** en 3 archivos, contra la base aislada `al_horno_test` recreada en cada ejecución | `resultados/pruebas-unidad-integracion.txt` |
| Navegador (Playwright, Chromium) | `npx playwright test --trace off` | **26/26**: 24 en escritorio y el recorrido de interfaz en tablet y teléfono **emulados** | `resultados/pruebas-navegador.txt` |
| Dependencias | `npm audit` | 0 vulnerabilidades (0 críticas, 0 altas, 0 moderadas, 0 bajas) | `resultados/escaneo-seguridad.txt` |
| Secretos y rutas | `npm run seguridad:escaneo` | 0 hallazgos críticos o altos en 147 archivos versionados e historial de Git; 27 rutas de API, todas con control salvo las 6 públicas declaradas y protegidas por su cuenta | `resultados/escaneo-seguridad.txt` |
| Respaldo cifrado y restauración | `npm run respaldo:simulacro` | 48 tablas restauradas en `al_horno_restauracion` con conteos idénticos; alteración del archivo detectada; llave incorrecta rechazada; sin texto plano en el archivo | `resultados/simulacro-respaldo.txt` |
| Revisión visual | `npm run capturas` y revisión de cada pantalla a 1440, 1280, 1024 y 390 px | 19 secciones sin errores de consola ni desbordes horizontales | `docs/capturas/` |

## Defectos reales encontrados y corregidos en esta entrega

1. **La contingencia manual de plataformas fallaba siempre.** El adaptador no marcaba el pedido como ingreso manual. Se corrigió y ahora un identificador repetido devuelve conflicto (E2, I1).
2. **Error de hidratación en el Tracker público.** El reloj del servidor y el del navegador diferían en el primer render. Ahora parte de la hora del servidor.
3. **Ventas fuera de 11–23 h invisibles en el Panel.** La gráfica ahora amplía su rango si hubo ventas fuera de ese horario.
4. **Detalles de interfaz:**
   - "a. m.." con doble punto: se pasó a hora de 24 h.
   - Plurales incorrectos ("1 lotes", "1 productos").
   - Recetas desbordaba en el teléfono y repetía nombres sin tamaño.
   - Promociones enviaban fecha con hora y ordenaban por una columna inexistente.
5. **Marca ajena en los metadatos del RIDE.** Se retiró "Linda's Beauty Shop".
6. **Endurecimiento contra clickjacking.** `X-Frame-Options: DENY` y `frame-ancestors 'none'` (antes `SAMEORIGIN`/`'self'`).
7. **Falso positivo del escáner de secretos.** El patrón cruzaba líneas vacías. Se corrigió y se comprobó que sigue detectando un secreto real de prueba.

Ninguna prueba se debilitó para quedar en verde. En dos casos se corrigió la prueba porque esperaba un comportamiento incorrecto:
- Caja **no** debe poder cancelar un pedido ya en producción; ahora lo cancela la propietaria.
- La contingencia repetida debe dar conflicto, no éxito.

## Qué NO se probó y por qué

| No probado | Motivo |
|---|---|
| Impresoras físicas, papel, corte y conexión USB/red/ESC/POS | No hay hardware en este entorno; adaptador simulado (estados: lista, sin papel, desconectada, acuse perdido) |
| Tablets y teléfonos reales | Solo emulación de Chromium (iPad gen 7 y Pixel 7 emulados); falta prueba en los equipos del local |
| Safari y Firefox | Solo se ejecutó Chromium |
| WhatsApp, PedidosYa, Uber Eats y SRI reales | Desactivados por mandato; sin credenciales ni autorización |
| Carga sostenida (muchas cajas simultáneas durante horas) | Fuera del alcance de esta entrega; la concurrencia se probó a nivel de transacción |
| Clic en cada botón de cada formulario secundario | Los flujos críticos se recorren con clics reales y el resto se cubre por API o revisión manual (ver matriz, fila §11) |
| Restauración desde un respaldo almacenado fuera del servidor | El simulacro usa el mismo equipo; falta definir el destino externo (ver presupuesto) |

Nota: las pruebas de navegador usan la base de desarrollo (`al_horno`) y dejan pedidos de prueba. `npm run db:reset` la deja limpia.
