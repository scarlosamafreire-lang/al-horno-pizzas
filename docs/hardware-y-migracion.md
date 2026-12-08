# Requisitos de hardware y plan de migración gradual

## Hardware (a validar físicamente antes de operar)

| Equipo | Mínimo recomendado | Notas |
|---|---|---|
| Caja | Computador o tablet de 10" o más con navegador actualizado; conexión por cable o wifi estable | El POS está pensado para tocar con el dedo (objetivos de 44 px o más) |
| Cocina (KDS) | Tablet de 10–12" o pantalla con mini-PC, en soporte fijo y lejos del calor y la grasa | Probado solo en emulación de 1024×768 |
| Impresora de caja | Térmica de 80 mm, ESC/POS, con red (preferible) o USB | Tickets internos, precuentas, RIDE y cierres |
| Impresora de cocina | Térmica de 80 mm, ESC/POS, con red y corte automático; resistente a la temperatura | Exclusiva para comandas |
| Agente de impresión | Pequeño programa local (por desarrollar) en un equipo siempre encendido del local | Envía los trabajos de la cola a las impresoras y confirma la impresión cuando el modelo lo permite. No se promete impresión silenciosa desde el navegador |
| Red | Router con IP fija para las impresoras; conexión de respaldo (datos móviles) | Para que la caja siga funcionando si cae la red principal |
| Despacho | Teléfono o tablet con navegador | Para servir, entregar en mostrador, despachar y confirmar entregas |
| Respaldo | Disco externo cifrado o almacenamiento en la nube controlado por el negocio | La llave se guarda aparte |

## Plan de migración gradual (sin apagar los sistemas actuales hasta aprobarlo)

| Fase | Qué se hace | Criterio para avanzar |
|---|---|---|
| 0. Hoy | Versión local con datos ficticios; revisión de Presidencia | Aprobación de `ahp-002-v0.1` |
| 1. Datos reales en pruebas | La propietaria carga menú, precios, recetas, insumos y existencias reales en un entorno de prueba privado | Disponibilidad y costos coinciden con un conteo físico |
| 2. Hardware | Comprar o asignar impresoras y tablet; desarrollar y probar el agente de impresión | 100 comandas de prueba sin pérdidas ni duplicados |
| 3. Marcha blanca en paralelo | Uno o dos turnos registrando en Al Horno **y** en el sistema actual; facturación solo en Contífico | Cierres de caja iguales en ambos sistemas |
| 4. Facturación en pruebas del SRI | RUC y firma reales en **ambiente de pruebas** del SRI, con establecimiento y punto de emisión propios | Comprobantes autorizados en pruebas para factura, consumidor final y nota de crédito |
| 5. Corte de facturación | Con autorización de Presidencia: producción SRI en Al Horno; Contífico queda solo para consulta | Primer cierre mensual conciliado |
| 6. Canales | Activar WhatsApp Business y luego cada plataforma, de a una, tras su aprobación | Una semana sin incidencias por canal |
| 7. Retiro de sistemas anteriores | Exportar el histórico necesario y dar de baja el programa de tickets | Aceptación del negocio |

En cada fase se crea una etiqueta de restauración en Git y un respaldo cifrado antes del cambio.
