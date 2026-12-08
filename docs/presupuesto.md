# Presupuesto (revisado en AHP-003)

**Gasto de AHP-001, AHP-002 y AHP-003: USD 0.**
- Todo corrió en el entorno local de la sesión.
- No se contrataron servicios, no se crearon cuentas y no se registraron tarjetas.
- Todas las dependencias son de código abierto: MIT, Apache-2.0, MPL-2.0 y OFL-1.1 para las fuentes.

**La estimación anterior no está aprobada.** AHP-003 pide revisar el presupuesto empezando por lo que Al Horno **ya tiene instalado**. Ese inventario aún no existe, por lo que **no se recomienda ninguna compra**. Las cifras de abajo son referencias para planificar, no cotizaciones.

## 1. Primero: inventario del equipo existente (pendiente, sin costo)

Para cada equipo hay que anotar marca, modelo y estado. Plantilla sugerida:

| Equipo | Qué anotar | Por qué importa |
|---|---|---|
| Computador de caja | Sistema operativo y versión, navegador, RAM, puertos USB y red | Puede alojar el agente de impresión, así que no haría falta un mini-PC |
| Impresora(s) actuales de tickets | Marca y modelo, ancho del papel (58 u 80 mm), conexión (USB, red o Bluetooth), si acepta ESC/POS | Si sirve, **no se compra**. Una sola impresora puede cubrir caja y cocina con dos destinos lógicos si el local lo prefiere. |
| Tablets o teléfonos del local | Modelo, sistema, tamaño de pantalla y si tienen soporte | Pueden servir como KDS o como caja móvil |
| Pantalla o TV en cocina | Tamaño, entrada HDMI y distancia de lectura | El KDS de alta visibilidad está pensado para 2 a 3 m |
| Red | Proveedor de internet, velocidad, router y si hay red separada para equipos | Estabilidad de SSE e impresión |
| Energía | ¿Hay UPS? ¿Cortes frecuentes? | Contingencia (`operacion-ahp003.md` §7) |
| Certificado de firma electrónica | ¿Existe? Entidad y fecha de vencimiento | Facturación propia (fase 4) |
| Contífico y el sistema de tickets actual | Plan, costo mensual y fecha de renovación | Ahorro real si se sustituyen; se mantienen hasta la migración autorizada |

## 2. Costos recurrentes de software (referencias al 08-12-2026; cotizar antes de decidir)

| Concepto | Rango mensual (USD) | Nota |
|---|---|---|
| Alojamiento: servicio web + PostgreSQL con respaldos | 13 – 26 (Render de pago) o una VPS de precio similar | Ver `previsualizacion-y-hosting.md`. El plan gratuito **no** sirve para operar. |
| Dominio propio | 1 – 3 (USD 10 a 40 al año) | Opcional al inicio |
| TLS | 0 | Let's Encrypt o el que incluya el proveedor |
| Respaldo externo | 0 – 5 | Además del respaldo cifrado propio, ya probado |
| WhatsApp Business Platform | Variable según las tarifas vigentes de Meta | Fase 6, solo con autorización |
| PedidosYa y Uber Eats | Comisión según contrato | **No se estima**: depende del contrato del local |

**Posible ahorro, a confirmar:** si la plataforma sustituye a Contífico y al programa de tickets, el costo actual de ambos se compara con el alojamiento. Sin el dato de lo que se paga hoy no se puede afirmar un ahorro.

## 3. Costos únicos posibles (solo si el inventario muestra que hacen falta)

| Concepto | Rango referencial (USD) | Condición |
|---|---|---|
| Firma electrónica (.p12) | 20 – 70 al año | Solo si no existe una vigente |
| Impresora térmica de red | 120 – 300 | **Solo** si la actual no sirve. No se asume que hagan falta dos. |
| Pantalla o tablet de cocina | 150 – 400 | Solo si no hay una utilizable |
| UPS para el router y la caja | 40 – 120 | Si hay cortes de luz frecuentes |

## 4. Trabajo de desarrollo pendiente (sin cotizar)

- Agente local de impresión, una vez conocidas las impresoras.
- Carga de los datos reales: menú, precios, recetas y costos.
- Aplicación de la plantilla de menú a la base.
- Configuración fiscal real y pruebas en el ambiente de pruebas del SRI, solo con autorización específica.
- Adaptadores oficiales de las plataformas, según su acceso.
