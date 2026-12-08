# Entrega AHP-002 a Eloísa — versión local funcional (v0.1)

**Qué es:** la primera versión funcional de Al Horno Pizzas, en un entorno local privado, con datos **ficticios**. Incluye backoffice completo, cuatro canales y cuatro modalidades, cocina sincronizada, Tracker propio, recetas versionadas, inventario por lotes, compras, finanzas y facturación electrónica **simulada**.

**Qué no es:** no está publicada ni lista para producción. No hay integraciones reales activas, no se ha emitido ningún comprobante real y no se ha probado con hardware físico. Los sistemas actuales (tickets internos y Contífico) siguen siendo los oficiales.

## Puntos de restauración (Git)

| Punto | En GitHub (rama fija) | Commit | Qué contiene |
|---|---|---|---|
| Estado inicial | `claude/restauracion-ahp-000-estado-inicial` | `5f2edb8` | Repositorio antes de AHP-002 (directivas únicamente) |
| Entrega v0.1 | `claude/restauracion-ahp-002-v0.1` | `64636d5` | Código, pruebas, capturas y documentos de esta entrega |

Desarrollo vivo: rama `claude/ahp-002-plataforma`.

También existen las etiquetas `ahp-000-estado-inicial` y `ahp-002-v0.1`, pero solo en la copia local: el acceso de esta sesión a GitHub permite publicar ramas y no etiquetas (respuesta 403). Por eso los puntos de restauración se publicaron como ramas fijas. Quien tenga permisos en el repositorio puede crear las etiquetas sobre esos mismos commits.

No se reescribió historial ni se borró nada. La rama `main` no se tocó. No se abrió pull request.

## Previsualización

La aplicación corre en `http://localhost:3000` **dentro del entorno de esta sesión**. No hay una previsualización pública: crear una exigiría una cuenta o un servicio de alojamiento, y eso requiere autorización (AHP-002 §12). Para verla en otro equipo, seguir [manual.md](manual.md). Las [capturas](capturas/) muestran cada módulo con datos de demostración.

## Documentos

- [manual.md](manual.md): arranque, cuentas ficticias, pantallas y recorridos de prueba
- [arquitectura.md](arquitectura.md): decisiones, componentes, modelo de dominio e invariantes
- [auditoria-reutilizacion.md](auditoria-reutilizacion.md): qué se tomó de Dinamyca ERP y Beauty Shop
- [integraciones-plataformas.md](integraciones-plataformas.md): WhatsApp, PedidosYa, Uber Eats, SRI y banco
- [matriz-requisitos.md](matriz-requisitos.md): requisito, implementación, prueba y estado
- [resultados-pruebas.md](resultados-pruebas.md): qué se ejecutó, qué falló y se corrigió, qué no se probó; salidas en [resultados/](resultados/)
- [riesgos-y-pendientes.md](riesgos-y-pendientes.md): decisiones pendientes, riesgos y limitaciones
- [hardware-y-migracion.md](hardware-y-migracion.md): equipos y plan de migración por fases
- [presupuesto.md](presupuesto.md): gasto de esta entrega (USD 0) y estimación referencial

## Resumen de verificación

| Verificación | Resultado |
|---|---|
| Tipos y compilación de producción local | Sin errores |
| Unidad e integración PostgreSQL | 30/30 |
| Navegador | 26/26: escritorio, más tablet y teléfono **emulados** |
| Dependencias y secretos | 0 hallazgos críticos o altos |
| Respaldo cifrado y restauración | Correcto |

## Próximo paso sugerido

Aprobar este hito y decidir los puntos D2–D4 de [riesgos-y-pendientes.md](riesgos-y-pendientes.md): alojamiento, recetas y precios reales, datos fiscales. Con eso se puede iniciar la fase 1 del plan de migración.
