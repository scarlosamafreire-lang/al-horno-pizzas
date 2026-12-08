# Riesgos, limitaciones y decisiones pendientes

## Decisiones que necesitan a Presidencia o a la propietaria

| # | Decisión | Por qué no se tomó sola |
|---|---|---|
| D1 | Aprobar esta versión y el punto de restauración `ahp-002-v0.1` como hito | Lo exige AHP-002 §1 |
| D2 | Dónde alojar la operación real (servidor local en el negocio o nube) y quién lo administra | Implica costo y operación real |
| D3 | Recetas, cantidades, mermas, costos, menú y precios **reales** | Solo la propietaria los define; los actuales son ficticios |
| D4 | Datos fiscales reales (RUC, razón social, establecimiento y punto de emisión) y firma electrónica | Requiere verificar el RUC y no chocar con la secuencia de Contífico |
| D5 | Límite de factura a consumidor final y restricciones de nota de crédito | El sistema usa USD 50 y bloquea nota de crédito a consumidor final según la auditoría de Beauty Shop; **hay que confirmarlo con la normativa SRI vigente** antes de facturar de verdad |
| D6 | Bancos aceptados y datos de transferencia reales | Son configurables; hoy son ficticios |
| D7 | Activar WhatsApp Business, PedidosYa y Uber Eats (cuentas, contratos, comisiones) | Costo, contrato y autorización externa |
| D8 | Modelos de impresoras y del dispositivo de cocina | Hay que validarlos físicamente antes de operar |
| D9 | Calendario de migración desde el programa de tickets y Contífico | Ambos siguen en uso hasta la migración aprobada |
| D10 | Política de respaldo externo: dónde se guarda la copia cifrada y quién custodia la llave | La llave no puede vivir junto al respaldo |

## Riesgos

| Riesgo | Impacto | Mitigación actual | Pendiente |
|---|---|---|---|
| Fórmulas ficticias usadas como reales | Disponibilidad y costos falsos | Avisos visibles en Menú, Recetas, Panel y POS | Cargar las recetas de la propietaria y validarlas con producción real |
| Impresión desde un navegador no es confiable | Comandas que no salen | Cola persistente, comanda siempre visible en el KDS, estado incierto, reintento sin duplicar | Agente de impresión local con los modelos reales (ESC/POS por red o USB) |
| Corte de internet o de luz en el local | Caja detenida | Ninguna fuera de línea en esta versión | Decidir entre servidor local o nube con conexión de respaldo; procedimiento manual de contingencia |
| Formato provisional de PedidosYa | Webhook incompatible al activar | Normalización interna y contingencia manual | Ajustar con la documentación protegida por NDA |
| Verificación bancaria manual | Error humano al confirmar transferencias | Monto exacto, banco aceptado, referencia única, casilla "vi el abono" y bitácora | Conector bancario, solo si el banco lo ofrece y se autoriza |
| Llave de respaldo perdida | Respaldos irrecuperables | Documentado | Custodia dual de la llave (propietaria + resguardo físico) |
| Normativa SRI cambiante | Rechazo de comprobantes | Validaciones y ambiente de pruebas | Revisar la ficha técnica vigente antes de activar |
| Concurrencia a gran escala sin probar | Lentitud en hora pico | Transacciones cortas e índices | Prueba de carga con el volumen real |
| Sesión en dispositivos compartidos | Acceso indebido | Sesiones de 12 h, cierre de sesión, roles mínimos | Usuario individual por persona, PIN rápido o cierre por inactividad (pendiente) |

## Limitaciones conocidas de esta versión

- Sin modo fuera de línea.
- Sin agente de impresión real.
- Sin envío real de WhatsApp, plantillas ni campañas.
- Sin conexión real con plataformas ni SRI.
- Sin edición de un pedido después de crearlo: se cancela y se crea de nuevo, con trazabilidad.
- Sin devoluciones parciales de ítems: se hace un reembolso del pago con motivo.
- Sin multi-local.
- Sin reportes exportables a Excel o PDF, salvo el RIDE.
- Logo y marca provisionales.
