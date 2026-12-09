# Evaluación de reutilización para un producto gastronómico de Tribuxify (AHP-004 §12)

**Alcance:** evaluación escrita. No se implementó una arquitectura multiempresa ni multisucursal, no se extrajo código a otro repositorio y no se tocó ningún otro repositorio. El código sigue siendo exclusivo de Al Horno.

**Base:** rama `claude/ahp-002-plataforma` (528a15a y lo que siga de AHP-004). Unas 6000 líneas de servidor y bibliotecas en TypeScript. Las cifras de líneas son aproximadas y sirven para dimensionar.

## Conclusión

Alrededor de dos tercios del servidor sirve para cualquier restaurante de producción por receta (pizzería, comida rápida, cafetería con cocina), con poca adaptación. Lo que impide venderlo hoy como producto no es el dominio, sino tres supuestos de una sola empresa:

1. **Un solo emisor fiscal y un solo local.** No hay `empresa_id` ni `local_id` en las tablas. Las secuencias de pedido, la caja, el inventario y la configuración son únicas.
2. **La identidad está en el código.** Nombre, colores Fuego & Masa, textos del Tracker y del PDF.
3. **Reglas fiscales de un régimen concreto.** Persona natural del régimen general, no obligada a llevar contabilidad (Ecuador). Otro régimen, como RIMPE o una sociedad, necesita revisión normativa y no solo configuración.

Recomendación: **no convertirlo en multiempresa todavía**. Primero, que Al Horno opere con datos reales y valide el circuito. Después, extraer los módulos de la tabla A detrás de interfaces y añadir el aislamiento por empresa como un proyecto aparte, con su propia directiva.

## A. Reutilizable casi sin cambios (genérico)

| Módulo | Archivos | Por qué es genérico | Ajuste necesario |
|---|---|---|---|
| Firma y XML SRI, clave de acceso, cálculo de impuestos, RIDE | `src/lib/sri/*` (unas 830 líneas, de Beauty Shop) | Sirve a cualquier emisor ecuatoriano | Ya recibe los datos del emisor como parámetro. Falta separar la banda de simulación de la marca. |
| Seguridad: sesiones, reautenticación, contraseñas, permisos por rol | `src/server/seguridad/*`, `http.ts` | No conoce la pizzería | Hacer configurable la matriz de roles (`permisos.ts`). |
| Bitácora inmutable y auditoría | `auditoria.ts`, disparadores `bitacora_inmutable` | Genérico | Ninguno. |
| Compuerta fail-closed para operaciones destructivas, respaldo cifrado | `scripts/guardia-bd.ts`, `scripts/respaldo.ts` | Genérico | Ninguno. |
| Exportación Excel, PDF y CSV; lector .xlsx | `src/lib/exportar/*` | Sin dependencias ni negocio | Título y marca como parámetro. |
| Importación con vista previa, huella y regla de origen | `importacion.ts` (motor) | El motor (validar, previsualizar, confirmar) es genérico | Las especificaciones por tipo (`SPECS`) son del dominio gastronómico y se mantienen. |
| Inventario por lotes FEFO, kardex, costo promedio, mermas | `inventario.ts` | Sirve para cualquier negocio con insumos perecibles | Ninguno. |
| Recetas versionadas con aprobación y subrecetas | `recetas.ts` | Restaurantes en general | Las clases «masa» y «extra» están pensadas para pizza; generalizarlas a «modificador». |
| Caja: turnos, arqueo por denominaciones, conciliación por forma de pago | `caja.ts` | Cualquier punto de venta | Denominaciones en dólares; parametrizar por moneda. |
| Cola de impresión con reintentos y contingencia | `impresion.ts` | Cualquier cocina con comanda | Plantillas de comanda configurables. |
| Tiempo real (SSE con pg_notify) | `tiempo-real.ts`, `/api/eventos` | Genérico | Ninguno. |

## B. Reutilizable con adaptación (gastronomía)

| Módulo | Qué se adapta |
|---|---|
| Pedidos, estados independientes de pago y preparación, modalidades (`pedidos.ts`, `edicion.ts`) | Las cuatro modalidades y los estados son de restaurante. «Al horno» es un estado opcional (`usa_horno_como_estado`). Tamaños y masas son modificadores de pizza: generalizar a variantes y modificadores. |
| Devoluciones y reembolsos con tope (`devoluciones.ts`) | El tratamiento fiscal (nota de crédito o tratamiento interno para consumidor final) es ecuatoriano. El resto es genérico. |
| Finanzas: ventas realizadas, costo real, comisiones y estado de resultados estimado (`finanzas.ts`, `reportes.ts`) | Las reglas son genéricas. Los rubros y el IVA dependen de Ecuador. |
| KDS y Tracker | Textos y marca. El Tracker muestra el nombre comercial. |
| Canales: WhatsApp y marketplaces (`canales/*`) | Los adaptadores están desactivados y son simuladores. Cada cliente necesita sus propios contratos y credenciales. No hay nada que reutilizar «encendido». |

## C. Específico de Al Horno (no se reutiliza)

- **Identidad:** Fuego & Masa en `globals.css`, `DESIGN.md`, `marco.tsx`, ingreso, Tracker y PDF. Es provisional hasta que llegue el logo real.
- **Configuración por defecto:** `CONFIG_POR_DEFECTO` en `config.ts` (nombre, tiempos de 10 a 20 minutos, bancos ficticios).
- **Semilla ficticia:** menú, recetas, insumos y cuentas `@demo.alhorno.test` en `scripts/semilla.ts`.
- **Decisiones fiscales confirmadas** para este negocio: régimen general, persona natural no obligada a llevar contabilidad.
- **Infraestructura:** blueprint de Render (`render.yaml`) con nombres de este servicio.

## D. Dependencias del negocio para un producto

- **Datos:** cada cliente carga su menú, recetas, costos, usuarios y comisiones. Las plantillas de §8 ya sirven para eso.
- **Fiscal:** certificado de firma del cliente, verificación de su RUC y de su régimen, y pruebas en el ambiente de pruebas del SRI antes de producción.
- **Hardware:** impresoras de comanda y de caja de cada local, validadas en sitio.
- **Contratos:** WhatsApp Business, PedidosYa y Uber Eats a nombre de cada cliente.

## E. Lo que haría falta para multiempresa (no implementado)

Queda solo como referencia, para estimar. No se recomienda empezarlo ahora.

1. Columna `empresa_id` en todas las tablas de negocio, con seguridad por fila (RLS de PostgreSQL) y la sesión atada a la empresa.
2. Secuencias, caja, configuración, emisor fiscal y bitácora por empresa. Después, por local.
3. Marca (colores, logo, nombre) como datos y no como CSS fijo.
4. Pruebas de aislamiento entre empresas: un usuario de A nunca ve, modifica ni exporta datos de B.
5. Facturación del propio servicio, soporte y respaldo por cliente. Eso es un modelo de negocio, no solo código.

**Riesgo principal de adelantarlo:** mezclar el aislamiento entre empresas con el arranque de Al Horno añadiría riesgo a la operación real sin beneficio para la propietaria.
