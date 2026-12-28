# Autorización complementaria AHP-004.1: despliegue de la v0.3 en la previsualización

Fecha: 2026-12-09. Presupuesto: USD 0. No es una aprobación para producción comercial.

## Estado en una línea

La actualización de v0.2 a v0.3 (commit `50f992f`) se **ensayó completa en local** con una copia equivalente a Render. El ensayo cubrió subir de versión, migrar, volver a la versión anterior y regresar a la nueva, sin pérdida de datos ni de contraseñas. **El despliegue en Render todavía no se ha hecho.** Esta sesión no tiene acceso al panel ni a la API de Render, así que el botón lo pulsa Presidencia, con los pasos de abajo.

A las 2026-12-09, `https://al-horno-previa-mnnp.onrender.com` sigue sirviendo la v0.2:
- `/api/reportes` y `/api/datos` responden 404.
- La auditoría pública pasa 12 de 12 comprobaciones (`docs/resultados/ahp004-1/render-publico-antes-del-despliegue.json`).

## Disposiciones

| # | Disposición | Estado | Evidencia |
|---|---|---|---|
| 1 | Conservar los puntos de restauración | Cumplida. No se borró ni movió ninguna rama `claude/restauracion-*`. La v0.3 tiene la suya: `claude/restauracion-ahp-004-v0.3` → `50f992f`. | `git ls-remote` (abajo) |
| 2 | Verificar la vuelta atrás y la compatibilidad de la base antes de la migración 005 | Cumplida en el ensayo. La v0.2 arranca y pasa 24 de 24 comprobaciones sobre la base ya migrada a 005. | §Ensayo |
| 3 | Mantener la URL y las credenciales | Previsto en el procedimiento: se despliega sobre el mismo servicio y no se toca ninguna variable. El arranque conserva usuarios y contraseñas; la huella de claves es idéntica en las 5 etapas. | `conteos-ensayo.txt` |
| 4 | Preservar los datos ficticios | Cumplida en el ensayo. La migración 005 solo añade cosas y el arranque no vuelve a sembrar una base con datos. | `conteos-ensayo.txt` |
| 5 | Verificar las 21 secciones y los 18 reportes | Cumplida en el ensayo, con los 6 roles. En Render queda pendiente hasta tener `AHP_CLAVE_PRUEBA`. | `2-v03-migrada.json`, `4-v03-final.json` |
| 6 | Auditoría autenticada con `AHP_CLAVE_PRUEBA` | **Pendiente.** El secreto aún no existe en el entorno de esta sesión. | — |
| 7 | Edición de pedidos, devoluciones, caja, inventario y cocina | Cumplida en el ensayo: 10 comprobaciones específicas en verde. | §Ensayo |
| 8 | Integraciones reales desactivadas | Cumplida. En Render y en el ensayo, los webhooks de WhatsApp, PedidosYa y Uber Eats responden 423. La factura es solo simulada («SIN VALIDEZ TRIBUTARIA»). | JSON públicos |
| 9 | Sin reescribir el historial ni hacer force push | Cumplida. Solo se hicieron commits nuevos y `git push` normal. | — |
| 10 | Evidencia de despliegue, pruebas y recursos | Hay evidencia del ensayo y de los recursos. La del despliegue en Render se completará cuando Presidencia despliegue. | este documento |

Los commits sin firma siguen como incidencia conocida, según la autorización. No se tocaron.

## Ensayo de actualización (local, equivalente a Render)

Configuración del ensayo:
- **Base:** PostgreSQL 16 propio en el puerto 5434, con dueño del esquema y rol de aplicación separados, igual que en Render.
- **Arranque:** el mismo script de Render (`scripts/iniciar-previsualizacion.sh`), con `NODE_ENV=production` y las mismas variables que fija `render.yaml`.
  - Valores de las variables: `AHP_AMBIENTE=demo`, `AHP_ACCESOS_DEMO=no`, `AHP_PROXIES_CONFIABLES=1` e integraciones en `no`.
  - Secretos: generados para el ensayo. Están fuera del repositorio y no aparecen en la evidencia (se comprobó buscándolos en los archivos).
- **Versiones:**
  - v0.2: `7d66f88`, el punto `claude/restauracion-pre-ahp-004`.
  - v0.3: `50f992f`.

| Etapa | Versión | Resultado | Pedidos | Pagos | Kardex | Bitácora | Usuarios | Huella de claves | Migraciones |
|---|---|---|---|---|---|---|---|---|---|
| 1. Base vacía, semilla | v0.2 | arranca | 0 | 0 | 23 | 0 | 6 | 523537752 | 4 |
| 2. Verificación con datos | v0.2 | **24/24** | 1 | 1 | 34 | 37 | 6 | 523537752 | 4 |
| 3. Actualización (aplica 005), antes de verificar | v0.3 | **36/36** | 1 | 1 | 34 | 37 | 6 | 523537752 | **5** |
| 4. Vuelta atrás sobre el esquema 005 | v0.2 | **24/24** | 5 | 7 | 78 | 121 | 6 | 523537752 | 5 |
| 5. Regreso a la nueva versión | v0.3 | **36/36** | 8 | 11 | 111 | 188 | 6 | 523537752 | 5 |

Los conteos completos de cada etapa están en `docs/resultados/ahp004-1/conteos-ensayo.txt`.

Lo que muestra:
- **La migración 005 no borra nada.** Justo después de aplicarla, los conteos son los mismos que antes en todas las tablas (etapa 3 igual a etapa 2: 1 pedido, 1 pago, 34 kardex, 37 bitácora, 1 comprobante). Los usuarios y sus contraseñas no cambian: la huella `523537752` es la misma en las cinco etapas.
- **La semilla no se repite.** El arranque registra «la base ya tiene datos: se conservan».
- **Volver atrás funciona sin restaurar la base.** El código v0.2 ignora las columnas y tablas nuevas, y el circuito mostrador → cobro → cocina → despacho → entregado se completa. Por eso, si algo falla en Render, basta con volver a desplegar el commit anterior; no hace falta tocar la base.
- Después de volver a la v0.3, los pedidos creados con la v0.2 siguen visibles y operables.

Lo que el verificador comprueba en la v0.3, además de las 24 comprobaciones de la v0.2:
- Las 21 secciones, con los 6 roles. Cada rol abre las suyas y ve «sin acceso» en las demás.
- Reportes:
  - los 18 reportes generan con datos de la base;
  - la exportación a Excel y PDF funciona;
  - cocina recibe 403 en reportes.
- **Edición de pedidos:**
  - recotiza el pedido y guarda versiones (2);
  - deja la diferencia por cobrar (150 ¢);
  - el inventario solo descuenta lo agregado (10 → 11 insumos).
- **Cocina:**
  - «Listo» queda bloqueado (409) hasta confirmar el cambio;
  - el KDS muestra el aviso «Pedido modificado»;
  - tras pulsar «Enterado», el pedido pasa a listo.
- **Devoluciones:**
  - un reembolso mayor que lo devuelto se rechaza (400);
  - repetir la solicitud con la misma clave de idempotencia la registra una sola vez.
- **Caja:**
  - la conciliación por forma de pago incluye el reembolso (efectivo reembolsado 300 ¢);
  - las transferencias por verificar aparecen separadas del ingreso.

Durante el ensayo apareció un error en el verificador, no en la aplicación: leía el campo `reembolsado`, pero la API lo devuelve como `reembolsado_centavos`. Se corrigió y se volvió a ejecutar. También se añadió una comprobación pública que dice qué versión está servida (v0.2 responde 404 y v0.3 responde 401 en `/api/reportes` y `/api/datos`). Así se confirma el despliegue sin credenciales.

## Recursos medidos

| Medida | v0.2 | v0.3 | Límite del plan gratuito |
|---|---|---|---|
| Memoria pico del servidor Next durante la verificación completa | 181–217 MB | 214–235 MB | 512 MB |
| Tamaño de la base tras el ensayo (8 pedidos) | — | 12 MB | 1 GB |
| Pool de conexiones | 5 | 5 | — |
| Costo | USD 0 | USD 0 | — |

La v0.3 usa unos 20–35 MB más de memoria que la v0.2 (reportes y exportación). Queda margen de más del 50 %.

## Pasos para Presidencia: desplegar `50f992f`

1. Abrir el servicio de la previsualización en el panel de Render (dashboard.render.com), sin crear uno nuevo.
2. Antes de nada, anotar el commit del despliegue activo (pestaña **Events**). Es el punto al que se vuelve si algo falla.
3. Pulsar **Manual Deploy → Deploy a specific commit** y elegir **`50f992f`** («AHP-004 §14…»).
   - No usar «Deploy latest commit». La rama ya tiene commits posteriores con documentación y el verificador, y la autorización es para `50f992f`.
4. No cambiar variables de entorno, secretos, base de datos ni plan.
5. En los registros del despliegue deben aparecer estas tres líneas:
   - `[previsualización] migraciones al día (sin borrar nada)`
   - `[previsualización] la base ya tiene datos: se conservan`
   - `✓ Ready`
6. Comprobación rápida, sin contraseñas: `https://al-horno-previa-mnnp.onrender.com/api/reportes` debe responder 401 (antes daba 404).

**Si algo falla:** en **Events**, elegir el despliegue anotado en el paso 2 y pulsar **Rollback**. Si no aparece, usar Manual Deploy con ese commit o con la rama `claude/restauracion-pre-ahp-004` (`7d66f88`). El ensayo demostró que la v0.2 funciona sobre la base ya migrada, así que no hay que restaurar la base.

## Auditoría autenticada (disposición 6)

El verificador necesita la contraseña de las cuentas ficticias de la previsualización, que es el valor de `AHP_CLAVE_DEMO` en Render. **No debe escribirse en el chat.**

Para configurarla:
1. Configurarla como secreto del entorno de Claude con el nombre `AHP_CLAVE_PRUEBA`, en los ajustes del entorno de la nube.
2. Iniciar una sesión nueva o pedir que se ejecute la auditoría.

Con el secreto presente, se ejecutará:

```bash
AHP_VERIFICAR_URL=https://al-horno-previa-mnnp.onrender.com AHP_INFORME=docs/resultados/ahp004-1/render-autenticado.json AHP_CAPTURAS_DIR=docs/capturas/ahp-004-1 npx tsx scripts/verificar-previsualizacion.ts
```

Se ejecutará contra Render el mismo conjunto de comprobaciones del ensayo:
- las públicas, que en Render incluyen además HSTS y la redirección a https;
- la de versión servida;
- las de roles y circuito;
- las de AHP-004.

Los registros que crea van marcados como verificación y son ficticios. No reinicia la base ni habilita ningún mecanismo público de reinicio.

## Puntos de restauración

Todos se conservan en el remoto, sin cambios:
- `claude/restauracion-ahp-000-estado-inicial` → `5f2edb8`
- `claude/restauracion-ahp-002-v0.1` → `64636d5`
- `claude/restauracion-ahp-003-1` → `7d66f88`
- `claude/restauracion-ahp-003-v0.2` → `8b79431`
- `claude/restauracion-pre-ahp-004` → `7d66f88`
- `claude/restauracion-ahp-004-v0.3` → `50f992f`

## Pendientes y riesgos

- **Despliegue en Render:** lo realiza Presidencia (pasos arriba). Cuando esté hecho se repetirá la auditoría pública, que debe indicar «versión servida: v0.3».
- **Auditoría autenticada en Render:** depende de `AHP_CLAVE_PRUEBA`.
- **Plan gratuito de Render:** el servicio se suspende sin tráfico. La primera petición tras la suspensión tarda de 30 a 60 s. El ensayo local no mide ese arranque en frío.
- **Ensayo no idéntico a Render:** no reproduce la red de Render ni su PostgreSQL gestionado. La versión de PostgreSQL (16), los roles y las variables sí son iguales.
- **No es producción:** facturación SRI simulada, integraciones apagadas y datos ficticios. Esta versión no está lista para producción comercial.

## Estado del despliegue en Render (verificado el 2026-12-19)

- La API de Render muestra activo el despliegue `dep-dccpg75g1s2s73fcshi0`, con el commit **`4d37398`**, terminado el 2026-12-09 a las 18:05 UTC. Se publicó con «último commit», no con `50f992f`.
- `4d37398` solo añade documentación y el verificador sobre `50f992f`. El código de la aplicación es idéntico: `git diff 50f992f 4d37398` no muestra cambios en `src`, `db`, `package.json`, `package-lock.json`, `render.yaml` ni en los scripts de arranque. Por eso no se volvió a desplegar.
- Despliegue anterior, para revertir: `7d66f88`, la v0.2, ahora desactivado. El ensayo demostró que la v0.2 funciona sobre el esquema 005.
- Auditoría pública posterior: **13 de 13**, con «versión servida: v0.3» (`/api/reportes` y `/api/datos` responden 401 sin sesión). Evidencia: `docs/resultados/ahp004-1/render-publico-despues.json`.
- Los registros de arranque de ese despliegue ya no están disponibles en Render. La conservación de datos y credenciales en Render se comprobará con la auditoría autenticada, que sigue pendiente de `AHP_CLAVE_PRUEBA`.

## Auditoría autenticada en Render (disposición 6), 2026-12-28

- **Clave:** la contraseña de las cuentas ficticias (`AHP_CLAVE_DEMO`) se leyó de Render con la clave de API de la sesión. Se pasó al verificador como `AHP_CLAVE_PRUEBA` solo durante la ejecución y no quedó guardada en el repositorio, en la configuración del entorno ni en la evidencia (se comprobó buscándola en los archivos).
- **Resultado: 39 de 39 comprobaciones correctas** contra https://al-horno-previa-mnnp.onrender.com, con el código `ad3d5e2` y la carta real cargada. Cubre:
  - las 21 secciones con los 6 roles (caja ve ahora 11 secciones, Cocina incluida);
  - los 18 reportes con exportación a Excel y PDF;
  - la edición de pedidos con versiones y saldo;
  - el inventario, que solo descuenta lo agregado;
  - Cocina: «Listo» bloqueado hasta «Enterado»;
  - las devoluciones con tope e idempotencia;
  - la conciliación de caja;
  - el circuito completo y el Tracker;
  - la factura solo simulada y las integraciones apagadas.
- **Evidencia:** `docs/resultados/auditoria-render/render-autenticado.json` y 36 capturas en `docs/capturas/auditoria-render/`.
- **Incidencias durante la auditoría:**
  1. El primer intento se agotó en 30 segundos mientras el servicio gratuito arrancaba en frío.
  2. Faltó mozzarella vigente, porque las ventas de prueba de la carta la consumieron: el sistema bloqueó la venta, como debe. Se repusieron existencias de demostración y el cargador ahora descuenta lo reservado.
  3. El verificador tenía una carrera tras pulsar «Enterado» que solo se nota con la latencia de Render. Ahora espera a que desaparezca el aviso.

  Ninguna de las tres fue un fallo de la aplicación.
