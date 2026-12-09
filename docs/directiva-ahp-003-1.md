# Directiva AHP-003.1: previsualización privada y preservación del historial

Informe de ejecución (09-12-2026). Gasto: **USD 0**. No se tocó `main`, no se reescribió historial, no se creó ninguna cuenta y no se activó ninguna integración.

## Resumen

| Punto | Estado |
|---|---|
| §1 Historial | **Cumplido.** 7fcfd89 y 2a9e63c se conservan. Sin force push ni rebase. Todos los puntos de restauración intactos. |
| §2 Previsualización en Render gratuito | **Preparada y ensayada; falta la cuenta de Presidencia.** No puedo crear cuentas externas. Los pasos exactos están en §2.3. |
| §3 Verificación del entorno desplegado | **Ensayada localmente** con la misma configuración: 24 de 24 comprobaciones, y 23 de 23 tras reiniciar. Falta repetirla sobre la URL real, con el mismo script. |
| §4 Capturas del sistema desplegado | Hay 35 capturas del **ensayo local**. Las de la URL de Render se tomarán al desplegar. |
| §5 URL privada funcional | **Pendiente** de que Presidencia aplique el blueprint (unos 15 minutos de su parte). |

---

## §1. Historial de GitHub

- **Commits conservados:** 7fcfd89 y 2a9e63c están intactos en `claude/ahp-002-plataforma`. No hubo force push, rebase ni cambios de autoría.
- **Puntos de restauración intactos:**
  - `claude/restauracion-ahp-000-estado-inicial` (5f2edb8).
  - `claude/restauracion-ahp-002-v0.1` (64636d5).
  - `claude/restauracion-ahp-003-v0.2` (8b79431).
- **Identidad y firma de los commits futuros:** Git está configurado con `Claude <noreply@anthropic.com>` y firma SSH (`commit.gpgsign=true`, `gpg.format=ssh`, clave de firma del entorno). Comprobado con `git cat-file`: **todos** los commits de la sesión llevan firma SSH, y los dos señalados no la tienen. No se desactivó ni se eludió ningún control.

### Incidencia conocida: aviso del hook de commits

- **Qué pasa.** Al terminar cada turno, el hook del entorno avisa que 7fcfd89 y 2a9e63c aparecerán como «Unverified» en GitHub, porque no tienen firma y su correo no es `noreply@anthropic.com`. Propone un rebase que reescribiría el historial y un envío forzado.
- **Por qué no se aplica.** Los dos commits son de la propietaria del repositorio y contienen la consolidación de AHP-003 y el texto de la directiva. AHP-003 §1 y AHP-003.1 §1 prohíben reescribirlos. Además, reescribirlos rompería `claude/restauracion-ahp-003-v0.2`.
- **Efecto.** Es solo una marca visual en GitHub. No afecta al código, a las pruebas ni a la integridad del historial.
- **Qué esperar.** El aviso **seguirá apareciendo** en cada turno. Se registra como incidencia conocida y no requiere acción.

---

## §2. Previsualización privada en Render (plan gratuito)

### 2.1 Qué quedó preparado en el repositorio

| Pieza | Qué hace |
|---|---|
| `render.yaml` (blueprint) | Declara **un servicio web `free` y una base PostgreSQL 16 `free`**. Detalles abajo. |
| `scripts/iniciar-previsualizacion.sh` | Es el comando de inicio. Prepara la base y luego reemplaza el shell por `next start` (con `exec`), así no quedan procesos auxiliares ocupando memoria. El servidor web **no conserva** la credencial del dueño de la base. |
| `scripts/arrancar-previsualizacion.ts` | Es la **compuerta** de arranque. Detalles abajo. |
| `scripts/verificar-previsualizacion.ts` | Verifica la URL desplegada (§3). |
| `next.config.ts` y `src/app/robots.ts` | Protección contra indexación: `X-Robots-Tag: noindex, nofollow, noarchive` en todas las respuestas, `robots.txt` con `Disallow: /` y meta robots. HSTS en producción. |

**El blueprint (`render.yaml`):**
- Plan `free` explícito en los dos recursos. Por defecto, la base de Render usa un plan de pago, así que el campo es imprescindible.
- Sin despliegue automático (`autoDeployTrigger: off`): cada despliegue lo inicia una persona.
- La base **sin acceso desde Internet** (`ipAllowList: []`): solo la alcanza el servicio web, por la red interna de Render.
- Los secretos los genera Render, no están en Git.
- Todas las integraciones en `no`.

**La compuerta de arranque (`arrancar-previsualizacion.ts`):**
- Se niega a arrancar si el ambiente no es `demo`, si alguna integración real está activada, si se piden accesos de demostración visibles o si los secretos son débiles. La contraseña del manual no se admite.
- Aplica las migraciones **sin borrar nada**.
- Carga la semilla **ficticia solo si la base está vacía**: un reinicio no borra lo que se probó.
- Crea un **rol de aplicación separado** (`ahp_app`, sin permisos de estructura ni de modificar la bitácora) cuando el proveedor lo permite. Si no lo permite, sigue con un solo rol y lo avisa.

**Requisitos de la directiva:**
- **HTTPS:** lo da Render en su dominio `onrender.com`.
- **Autenticación:** la de la propia aplicación. Seis cuentas ficticias por rol, con una contraseña **generada por Render** (`AHP_CLAVE_DEMO`) que no aparece en el ingreso ni en Git. La contraseña del manual **no sirve** allí: el verificador lo comprueba.
- **Integraciones:** todas desactivadas. Los webhooks responden 423 y no hay transmisión al SRI.
- **Arquitectura:** sin cambios para adaptarla al alojamiento. Se mantienen el mismo Next.js, PostgreSQL, SSE y `LISTEN/NOTIFY`.

### 2.2 PostgreSQL: Render frente a una alternativa persistente

Términos consultados el 09-12-2026 en render.com/docs/free, render.com/docs/blueprint-spec, render.com/docs/build-pipeline y neon.com/docs/introduction/plans.

| | **Render Postgres free** (recomendado para la revisión) | **Neon free** (alternativa persistente) |
|---|---|---|
| Duración | **Caduca a los 30 días** de creada; 14 días de gracia y luego se borra | Sin caducidad |
| Almacenamiento | 1 GB | 1 GB por proyecto |
| Respaldos | Ninguno | Historial limitado del plan gratuito |
| Cómputo | Siempre disponible | 100 CU-horas al mes. Si se agotan, se suspende hasta el mes siguiente; los datos no se borran. |
| Conexiones | Hasta 100 | Para `LISTEN/NOTIFY` (tiempo real) hay que usar la conexión **directa**, no la agrupada (pooled) |
| Cuentas | La misma cuenta de Render | **Una segunda cuenta**, en Neon |
| Red | Interna, sin exposición a Internet | Pública con TLS (`sslmode=require`) |

**Recomendación:** Render Postgres. Una sola cuenta y una base que no se expone a Internet cubren una revisión de 2 a 4 semanas, y que caduque sola es una ventaja para datos de prueba.

Neon solo conviene si la revisión dura más de 30 días. En ese caso:
1. Crear el proyecto en Neon.
2. En Render → servicio → Environment, reemplazar `DATABASE_URL_MIGRACION` por la cadena **directa** de Neon con `?sslmode=require`.
3. Borrar la base de Render.

No cambia el código. Si Neon no permitiera crear el rol de aplicación, el arranque sigue con un solo rol y lo avisa.

### 2.3 Pasos exactos para Presidencia (unos 15 minutos)

Si **en cualquier paso** se pide tarjeta, un plan de pago o una «upgrade», **hay que detenerse**: nada de esto lo requiere.

1. **Crear la cuenta.**
   - Entrar en https://dashboard.render.com/register y registrarse con un correo **bajo control de Presidencia**.
   - Queda en el plan gratuito, el espacio de trabajo «Hobby». **No agregar método de pago.**
2. **Conectar solo este repositorio.**
   - En Render, elegir «Connect GitHub» e instalar la aplicación de Render en GitHub.
   - En la pantalla de GitHub, elegir **«Only select repositories»** y marcar **solo** `scarlosamafreire-lang/al-horno-pizzas`.
   - Si la cuenta de GitHub del repositorio no es de Presidencia, este paso lo aprueba quien la administra. Es un acceso de solo lectura al código.
3. **Aplicar el blueprint.**
   - En el panel de Render: **New → Blueprint**.
   - Elegir el repositorio `al-horno-pizzas` y la rama **`claude/ahp-002-plataforma`**.
   - Render lee `render.yaml` y lista **dos recursos**: `al-horno-previa` (Web Service, **Free**) y `al-horno-previa-bd` (PostgreSQL, **Free**). Comprobar que el costo mostrado es **$0**.
   - Elegir un nombre para el blueprint, por ejemplo `al-horno-previa`, y luego **Apply**.
4. **Esperar el primer despliegue**, de 5 a 10 minutos. En `al-horno-previa` → **Logs** deben aparecer estas líneas:
   ```
   [previsualización] base: rol de aplicación separado del dueño del esquema   (o «un solo rol»)
   [previsualización] migraciones al día (sin borrar nada)
   [previsualización] base vacía: semilla FICTICIA cargada
   ✓ Ready
   ```
   Si aparece «Previsualización BLOQUEADA», la compuerta detectó una configuración insegura y el servidor no arrancó. Copiar ese mensaje y enviarlo.
5. **Obtener la URL.** Aparece arriba en el servicio, con la forma `https://al-horno-previa-xxxx.onrender.com`.
6. **Obtener la contraseña de las cuentas ficticias.** En `al-horno-previa` → **Environment** → `AHP_CLAVE_DEMO` → mostrar el valor.
   - Entregarla **en persona** o por un canal privado a quienes evalúan.
   - **No** publicarla ni pegarla en chats o documentos.
   - Las cuentas son:

     | Correo | Rol |
     |---|---|
     | `propietaria@demo.alhorno.test` | Propietaria |
     | `admin@demo.alhorno.test` | Administración |
     | `caja@demo.alhorno.test` | Caja |
     | `cocina@demo.alhorno.test` | Cocina |
     | `despacho@demo.alhorno.test` | Despacho |
     | `consulta@demo.alhorno.test` | Consulta |

7. **Para que yo verifique la URL (§3) y tome las capturas reales (§4):**
   - Enviarme la **URL** por el chat.
   - **No** enviar la contraseña por el chat. Guardarla en la configuración del entorno de esta sesión de Claude (menú del entorno en la barra de título → Editar → variables) con el nombre **`AHP_CLAVE_PRUEBA`**. Una sesión nueva la toma.
   - Alternativa: Presidencia ejecuta el verificador en un equipo con Node 22:
     ```bash
     AHP_VERIFICAR_URL=https://<url> AHP_CLAVE_PRUEBA=<clave> AHP_CAPTURAS_DIR=docs/capturas-ahp003-1/render npx tsx scripts/verificar-previsualizacion.ts
     ```
8. **Nuevas versiones.** No se despliegan solas. Para publicar una nueva, usar **Manual Deploy → Deploy latest commit**.
9. **Al terminar la revisión.** En **Settings**, borrar el servicio y la base (**Delete**). La base gratuita se borra sola igualmente a los 30 días más 14 de gracia.

### 2.4 Limitaciones del alojamiento gratuito

| Limitación | Efecto en la revisión |
|---|---|
| El servicio **se duerme tras 15 minutos** sin tráfico y tarda **cerca de 1 minuto** en despertar (Render muestra una página de espera) | La primera visita del día es lenta. Al despertar, el arranque **no borra datos** (comprobado en el ensayo). Las pantallas abiertas se reconectan solas. |
| La base **caduca a los 30 días**, sin respaldos | Sirve solo para datos ficticios de revisión, nunca para operar. Para continuar, crear una nueva o pasar a Neon (§2.2). |
| 512 MB de RAM y 0,1 CPU | El servidor llegó a **278 MB** de pico durante la verificación completa. Con muchos usuarios a la vez estará más lento que en un local real. |
| 750 horas de instancia al mes por espacio de trabajo | Alcanzan para un servicio. No conviene crear un segundo servicio gratuito en la misma cuenta. |
| 500 minutos de compilación al mes (nivel Starter: 2 CPU y 8 GB) | Cada despliegue toma unos minutos. Sin método de pago, al agotarse los minutos **se detienen las compilaciones, sin cobro**. |
| Una sola instancia, sin disco persistente, sin consola SSH | No afecta: el estado vive en PostgreSQL. |
| Uso | Render desaconseja el plan gratuito para producción. **Esto no es producción.** |

---

## §3. Verificación del entorno desplegado

`scripts/verificar-previsualizacion.ts` recorre la URL con un navegador real. **Falla cerrado:** solo escribe si el panel se identifica como «Datos de demostración».

| Requisito de §3 | Comprobación automática |
|---|---|
| Dashboard, POS y caja, cocina, despacho, Tracker, inventario y recetas, finanzas, facturación y secciones administrativas | Los 6 roles en las 19 secciones: cada sección permitida carga sin errores de JavaScript ni respuestas 5xx, y cada no permitida muestra «sin acceso». Además: circuito mostrador → cobro → cocina → despacho → entregado, Tracker público y **factura simulada** (`autorizado_simulado`, «SIN VALIDEZ TRIBUTARIA»). |
| Persistencia de datos | Pedidos marcados «Verificación AHP-003.1» que se acumulan entre ejecuciones y entre reinicios. |
| Tiempo real | La cocina abierta muestra «Conectado en vivo» y recibe la comanda **sin recargar**. |
| Seguridad y permisos | `X-Robots-Tag`, `robots.txt`, meta robots, CSP con nonce, HSTS y redirección de `http` a `https` (solo en la URL real). Webhooks en 423, API sin sesión en 401, cocina sin acceso a finanzas por la API (403). La contraseña del manual es rechazada y el ingreso no muestra credenciales. |
| Diseño multidispositivo | Capturas a 1440 px (las 19 secciones), tablet 1024 × 768 y teléfono 390 × 844, más el Tracker público en los tres tamaños. |

### Resultado del ensayo local del despliegue

**Esto no es la URL de Render.** Simula Render con:
- la compilación de producción;
- el mismo comando de inicio (`iniciar-previsualizacion.sh`);
- PostgreSQL 16 en un clúster aparte, con una base nueva y vacía;
- secretos generados al momento.

Evidencia en `docs/resultados/ahp003-1/`.

| Ejecución | Resultado |
|---|---|
| Base nueva vacía | **24 correctas, 0 fallas** (`verificacion-ensayo-a.json`). La comanda llegó en vivo. Las comprobaciones de HSTS y de `http`→`https` no aplican en `localhost`. |
| Tras reiniciar el servicio sobre la misma base | **23 correctas, 0 fallas**; persistencia con 2 pedidos de verificación (`verificacion-ensayo-b.json`). |
| Rol del servidor web | `ahp_app`, sin permisos de estructura ni de UPDATE sobre la bitácora, también tras el reinicio. |
| Compuerta | Con `WHATSAPP_HABILITADO=si` o con `AHP_AMBIENTE` vacío, el arranque se bloquea y el servidor no arranca. |
| Memoria | El servidor llegó a 278 MB de pico, frente al límite de 512 MB. |

**Hallazgos del ensayo** (detalle en `revision-ahp-003.md` §H):
- **H-24:** el encabezado `X-Robots-Tag` no existía, aunque un documento de AHP-003 lo daba por incluido.
- **H-25:** al reiniciar, la separación de roles se perdía en silencio.

Los dos se reprodujeron, se corrigieron y se volvieron a comprobar.

**Pendiente:** repetir la verificación sobre la URL real con `AHP_CAPTURAS_DIR=docs/capturas-ahp003-1/render`, una vez desplegada (paso 7 de §2.3).

---

## §4. Aceptación visual

- **Capturas del ensayo local:** `docs/capturas-ahp003-1/ensayo-local/` (35 capturas: 22 a 1440 px, 7 en tablet y 6 en teléfono). Son del sistema funcionando con la configuración de despliegue, bajo la dirección Fuego & Masa.
- **Capturas de la URL de Render:** se tomarán con el mismo script al desplegar.
- **La aprobación técnica no implica aprobación visual.** Presidencia y Dirección Creativa deben evaluar personalmente el resultado, en la URL, desde sus propios dispositivos, antes de presentarlo a la propietaria. No declaro el diseño aprobado ni el sistema listo para producción.

---

## §5. Entregables

| Entregable | Estado |
|---|---|
| URL privada funcional | **Pendiente:** requiere la cuenta de Presidencia (§2.3, pasos 1 a 5) |
| Procedimiento seguro de acceso | §2.3, pasos 6 y 7 |
| Capturas actualizadas | Del ensayo local: listas. De Render: tras desplegar. |
| Resultados de pruebas | Ensayo: `docs/resultados/ahp003-1/`. Suite completa: `docs/resultados-pruebas.md`. |
| Limitaciones del alojamiento gratuito | §2.4 |
| Commit y punto de restauración | `claude/restauracion-ahp-003-1` (ver `entrega.md`) |
| Este informe | `docs/directiva-ahp-003-1.md` |
