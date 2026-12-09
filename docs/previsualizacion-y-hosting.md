# Previsualización privada y alojamiento (AHP-003 §6)

> **Actualización AHP-003.1:** el despliegue en Render gratuito está preparado y ensayado. Ver [directiva-ahp-003-1.md](directiva-ahp-003-1.md).

## 1. Qué se pudo entregar con costo cero y sin cuentas nuevas

| Entrega | Estado | Detalle |
|---|---|---|
| **Recorrido privado con capturas** | Entregado | Página privada de Claude, del propio dueño de la cuenta y no indexada, con el recorrido por módulo: 4 Tracker por modalidad, POS con pedido, pago pendiente, cocina con retrasos, permisos, errores, vacíos y la matriz de 5 tamaños. Se puede abrir desde el teléfono o computador de quien tenga la cuenta. Compartirla con Presidencia o con la propietaria es decisión del dueño, desde el menú de compartir de la página. Contiene **solo datos ficticios** y no muestra contraseñas. |
| **Capturas y comparativa en el repositorio** | Entregado | `docs/capturas-ahp003/comparacion.md`: 94 pares antes/después y 13 escenas nuevas. |
| **Aplicación viva navegable desde otros dispositivos** | **No fue posible** | Ver la causa exacta en §2. |

## 2. Por qué no hay una previsualización viva (causa exacta)

1. **El entorno de trabajo no sirve conexiones de entrada.** La aplicación corre en un contenedor temporal de esta sesión. `localhost:3000` solo existe dentro del contenedor, no tiene dirección pública y se destruye al terminar la sesión. No hay puerto ni túnel expuesto hacia Internet.
2. **Ninguna capacidad gratuita ya disponible ejecuta un servidor.** Las páginas privadas de Claude, la única capacidad de publicación disponible sin costo ni cuenta nueva, alojan **páginas estáticas**: no ejecutan Node.js, no tienen PostgreSQL y bloquean conexiones a otros servidores. La plataforma necesita un proceso Node permanente (SSE y `LISTEN/NOTIFY`), PostgreSQL y cookies de sesión. Por eso el recorrido se entregó como capturas y no como aplicación.
3. **Toda alternativa viva exige crear una cuenta externa**, sea un hosting gratuito o un túnel (Render, Cloudflare Tunnel, Railway, Fly.io, una VPS…). AHP-003 prohíbe crear cuentas, registrar tarjetas o contratar **sin autorización**. Algunas, además, piden tarjeta incluso en el plan gratuito.

**Pasos exactos para habilitarla** si Presidencia lo autoriza, en el orden de menor riesgo y costo cero:

1. La propietaria o Presidencia crea la cuenta del proveedor elegido (sugerido para **solo previsualización**: Render, plan gratuito; ver §3) con un correo del negocio. **No registrar tarjeta.**
2. Se crea una base PostgreSQL **separada** marcada como desechable, con la semilla ficticia. Nunca datos reales.
3. Variables: `AHP_AMBIENTE=demo` (sin accesos de demostración en el ingreso, sin simuladores de producción) y contraseñas **nuevas** por cuenta de prueba, entregadas en persona. La contraseña de demostración del repositorio no se usa fuera del equipo local.
4. Protección contra indexación: `X-Robots-Tag: noindex`, `robots.txt` y meta robots, más una URL no publicada. Integraciones reales desactivadas, como ya están por defecto (los webhooks responden 423). **Corrección (AHP-003.1):** en AHP-003 este punto decía que el encabezado ya estaba incluido, pero solo existía la meta robots. El encabezado y `robots.txt` se agregaron en el commit 6c43285 (hallazgo H-24).
5. Al terminar la revisión, borrar el servicio y la base.

Plazo estimado: 1 a 2 horas de trabajo una vez autorizada la cuenta.

## 3. Comparativa de alojamiento

### Requisitos de la plataforma

- Proceso Node.js **permanente**, por las conexiones SSE de larga duración y `LISTEN/NOTIFY` de PostgreSQL.
- PostgreSQL 16 persistente con **respaldos**.
- TLS.
- Unas 10 a 50 conexiones simultáneas en un local: pantallas de caja, cocina y despacho, más los Tracker abiertos.
- Latencia razonable desde Ecuador.
- Uso **comercial** permitido.

Precios y términos consultados el **08-12-2026** en las páginas públicas indicadas. **Deben verificarse otra vez al momento de decidir**: cambian con frecuencia. Ninguna opción se contrató.

| Opción | ¿Sirve para la previsualización? | ¿Sirve para operar? | Notas y términos vigentes |
|---|---|---|---|
| **Página privada de Claude** (lo usado) | Solo capturas o recorrido estático | No | Sin servidor ni base de datos. Costo 0 y sin cuenta nueva. |
| **Render, plan gratuito** | **Sí**, para 2 a 4 semanas de revisión | **No** | El servicio web se duerme tras 15 min sin tráfico (~1 min en despertar, lo que corta las SSE). La base gratuita **caduca a los 30 días**, tiene 1 GB y **no tiene respaldos**. El propio Render desaconseja el plan gratuito para producción. Uso comercial no prohibido. Fuente: render.com/pricing y render.com/docs/free. |
| **Render, de pago** | Sí | **Sí** | Servicio web siempre activo desde USD 7/mes (512 MB) y PostgreSQL desde USD 6/mes (256 MB) o USD 19/mes (1 GB) con respaldos. Unos **USD 13 a 26 al mes** para un local. |
| **VPS pequeña** (Hetzner, DigitalOcean u otra) con PostgreSQL propio | Sí | **Sí** | Precio fijo mensual de un dígito a unos 25 USD según proveedor y región (cotizar). Control total, SSE sin límites. **Los respaldos, actualizaciones y seguridad del servidor quedan a cargo del negocio** o de quien lo administre: es un costo de personas, no solo de máquina. |
| **Fly.io** | Sí | Sí | Sin plan gratuito para organizaciones nuevas: se paga por uso. Su PostgreSQL administrado arranca alrededor de USD 38/mes (foros de Fly.io, 2026). Caro para un solo local. |
| **Vercel, plan Hobby** | No recomendado | **No** | Los términos limitan el plan Hobby a **uso personal y no comercial**. Sus funciones sin servidor no mantienen SSE largas ni `LISTEN`, y haría falta una base externa. Fuente: vercel.com/docs/limits/fair-use-guidelines. |
| **Túnel desde un equipo del local** (p. ej. Cloudflare Tunnel con control de acceso) | Sí, mientras el equipo esté encendido | No como solución principal | Requiere cuenta. La disponibilidad depende de la luz y del internet del local, justo lo que se quiere proteger. |

**Recomendación técnica:**

- **Previsualización:** Render gratuito con base desechable, por su costo cero y su caducidad, que encaja con una revisión temporal.
- **Operación:** un plan de pago con PostgreSQL respaldado (Render de pago o una VPS administrada), decidido **después** de la aprobación de la propietaria y con cotización vigente.
- No se contrata nada en esta directiva.

## 4. Presupuesto

Ver `docs/presupuesto.md`, revisado en AHP-003: primero el inventario del hardware existente y ninguna compra sin ese inventario.
