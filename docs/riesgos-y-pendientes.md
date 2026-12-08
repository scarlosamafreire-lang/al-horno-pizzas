# Riesgos, limitaciones y decisiones pendientes (actualizado en AHP-003)

**Estado:** hito técnico local. **No** está aprobado visualmente, **no** está listo para producción y ninguna integración externa está activa.

## Decisiones que necesitan a Presidencia o a la propietaria

| # | Decisión | Por qué no se tomó sola |
|---|---|---|
| D1 | Revisar el punto de restauración `ahp-003-v0.2` y la evidencia visual (Eloísa y Presidencia); la propietaria valida marca y operación | La aprobación técnica no es aprobación visual (AHP-003 §7.4) |
| D2 | Dónde alojar la operación real y quién lo administra. Autorizar o no una cuenta para la previsualización viva (ver `previsualizacion-y-hosting.md`). | Implica crear cuentas, costo y operación real |
| D3 | Recetas, cantidades, mermas, costos, menú y precios **reales** | Solo la propietaria los define; los actuales son ficticios |
| D4 | Datos fiscales reales (RUC, razón social, establecimiento y punto de emisión) y firma electrónica | Requiere verificar el RUC y no chocar con la secuencia de Contífico |
| D5 | Límite de factura a consumidor final y restricciones de nota de crédito | Verificado en AHP-003 con las fuentes oficiales (`fiscal/normativa-sri-2026.md`): USD 50,00 exactos admite consumidor final; no hay nota de crédito a consumidor final. **Falta la revisión de la asesoría tributaria** del texto vigente antes de facturar de verdad. |
| D6 | Bancos aceptados y datos de transferencia reales | Son configurables; hoy son ficticios |
| D7 | Activar WhatsApp Business, PedidosYa y Uber Eats (cuentas, contratos, comisiones) | Costo, contrato y autorización externa |
| D8 | Inventario del equipo existente: impresoras, computador de caja, tablets, pantalla de cocina, red y energía (`presupuesto.md` §1) | Ninguna compra sin inventario; hay que validarlos físicamente antes de operar |
| D9 | Calendario de migración desde el programa de tickets y Contífico | Ambos siguen en uso hasta la migración aprobada |
| D10 | Política de respaldo externo: dónde se guarda la copia cifrada y quién custodia la llave | La llave no puede vivir junto al respaldo |

## Riesgos

| Riesgo | Impacto | Mitigación actual | Pendiente |
|---|---|---|---|
| Fórmulas ficticias usadas como reales | Disponibilidad y costos falsos | Avisos visibles en Menú, Recetas, Panel y POS | Cargar las recetas de la propietaria y validarlas con producción real |
| Impresión desde un navegador no es confiable | Comandas que no salen | Cola persistente, comanda siempre visible en el KDS, estado incierto, reintento sin duplicar | Agente de impresión local con los modelos reales (ESC/POS por red o USB) |
| Corte de internet o de luz en el local | Caja detenida | Aviso visible «Sin conexión», reconexión y puesta al día automáticas (H-12), envíos idempotentes y procedimiento manual (`operacion-ahp003.md` §7) | Ensayo de contingencia en el local; sin modo fuera de línea (decisión: no implementar sincronización fuera de línea riesgosa) |
| Formato provisional de PedidosYa | Webhook incompatible al activar | Normalización interna y contingencia manual | Ajustar con la documentación protegida por NDA |
| Verificación bancaria manual | Error humano al confirmar transferencias | Monto exacto, banco aceptado, referencia única, casilla "vi el abono" y bitácora | Conector bancario, solo si el banco lo ofrece y se autoriza |
| Llave de respaldo perdida | Respaldos irrecuperables | Documentado | Custodia dual de la llave (propietaria + resguardo físico) |
| Normativa SRI cambiante | Rechazo de comprobantes | Validaciones y ambiente de pruebas | Revisar la ficha técnica vigente antes de activar |
| Concurrencia en hora pico | Lentitud o duplicados | Prueba de carga local de 120 s con 40 SSE y 8 cajas: 0 duplicados y 0 errores 5xx; idempotencia concurrente corregida (H-11) | Repetirla en el alojamiento real; el contenedor no representa la red del local |
| Sesión en dispositivos compartidos | Acceso indebido | Inactividad por rol, bloqueo rápido, revocación inmediata (también del SSE abierto) y reautenticación (H-04) | Un usuario por persona, con contraseñas reales entregadas en persona |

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

## Pendientes físicos y externos (AHP-003 §8)

Nada de esta lista se puede cerrar desde el entorno de desarrollo.

| # | Pendiente | Quién | Qué lo desbloquea |
|---|---|---|---|
| P1 | Inventario del equipo existente (modelos, conexión, sistema operativo, papel, red, UPS) | Propietaria o encargado del local | Plantilla en `presupuesto.md` §1 |
| P2 | Prueba de las impresoras reales con el agente local (protocolo según el modelo) | Desarrollo, en el local | P1 |
| P3 | Prueba en tablets y teléfonos **físicos** del local; en AHP-003 solo hubo emulación en Chromium | Local y desarrollo | P1 |
| P4 | Firefox y Safari reales | Desarrollo | Un entorno con esos navegadores |
| P5 | Previsualización viva con HTTPS | Presidencia autoriza una cuenta de alojamiento | `previsualizacion-y-hosting.md` §2 |
| P6 | Menú, precios, recetas, mermas y costos reales | Propietaria | Plantilla CSV en `docs/plantillas` |
| P7 | RUC, establecimiento, punto de emisión y firma electrónica; secuencial coordinado con Contífico | Propietaria y asesoría tributaria | Autorización específica; sin emisiones hasta entonces |
| P8 | Revisión por la asesoría del art. 19 y de la resolución de notas de crédito vigentes | Asesoría tributaria | `fiscal/normativa-sri-2026.md` |
| P9 | Cuentas oficiales de WhatsApp Business, PedidosYa y Uber Eats | Propietaria y Presidencia | Contratos y autorización |
| P10 | Bancos y datos de transferencia reales | Propietaria | — |
| P11 | Custodia de la llave de respaldo y destino de la copia externa | Propietaria | D10 |
| P12 | Logo, fotografías y marca oficiales | Propietaria | Sustituyen la identidad provisional de DESIGN.md |
| P13 | Ensayo del procedimiento de contingencia con el personal | Local | P1 y P2 |
| P14 | Aprobación visual (Eloísa y Presidencia) y operativa (propietaria) | Dirección | Evidencia de AHP-003 |
