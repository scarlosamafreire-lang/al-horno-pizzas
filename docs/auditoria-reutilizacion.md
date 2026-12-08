# Auditoría de reutilización (fase 1 de AHP-001 / AHP-002 §1)

Revisión **no destructiva** de los repositorios privados del mismo titular, con acceso concedido en esta sesión:

| Repositorio | Commit revisado | Cambios hechos en el origen |
|---|---|---|
| `scarlosamafreire-lang/beauty-shop` | `419e533` | Ninguno (`git status` limpio) |
| `scarlosamafreire-lang/dinamyca-erp` | `11cb906` | Ninguno (`git status` limpio) |

Ninguno de los dos repositorios incluye archivo de licencia; son privados del mismo titular, por lo que la reutilización interna se considera autorizada por AHP-001/AHP-002. **No se copiaron** bases de datos, datos de clientes, contraseñas, credenciales, archivos `.env`, tokens ni marcas. Al revisar la entrega se encontró y eliminó un resto de marca ajena en los metadatos del PDF del RIDE (`src/lib/sri/ride.js`).

## Qué se reutilizó

| Origen | Módulo | Destino en Al Horno | Revisión hecha |
|---|---|---|---|
| Beauty Shop `src/einvoice/clave.js` | Clave de acceso de 49 dígitos (módulo 11) | `src/lib/sri/clave.js` | Sin dependencias; probado al emitir |
| Beauty Shop `src/einvoice/xml.js`, `calc.js`, `codes.js` | XML de factura y nota de crédito, cálculo de impuestos, catálogos SRI | `src/lib/sri/` | Ajustado a importes en centavos del pedido |
| Beauty Shop `server/sri-signer.mjs` | Firma XAdES-BES con `node-forge` 1.4.4 | `src/lib/sri/sri-signer.js`, `src/server/fiscal/firma.ts` | `npm audit` sin hallazgos; certificado de prueba generado en memoria |
| Beauty Shop `server/sri-ws.mjs` | Cliente SOAP de recepción/autorización | `src/lib/sri/sri-ws.js` | Solo se invoca si `SRI_TRANSMISION_HABILITADA=si`; hoy transporte simulado |
| Beauty Shop `src/einvoice/ride.js` | RIDE en PDF sin dependencias | `src/lib/sri/ride.js` | Marca ajena retirada |
| Beauty Shop `src/tax-id.js` | Validación de cédula/RUC | `src/lib/sri/tax-id.js` | — |
| Beauty Shop (criterio) | Nota de crédito no admitida a consumidor final; límite de consumidor final | `src/server/fiscal/emision.ts` | **Pendiente de confirmar con la normativa vigente** (ver riesgos) |
| Dinamyca ERP | Patrón de contraseñas scrypt, CSP con nonce por petición, estructura Next.js 16 + TypeScript + PostgreSQL | `src/server/seguridad/claves.ts`, `src/proxy.ts` | Reescrito para `pg` sin Prisma |

## Qué no se reutilizó y por qué

- **Pantallas de taller de Dinamyca** (órdenes de trabajo, vehículos, mapa de talleres): otro dominio; CLAUDE.md prohíbe adaptarlas literalmente.
- **Tienda, carrito y pago web de Beauty Shop**: AHP-002 prohíbe un checkout independiente.
- **Prisma (Dinamyca)**: se prefirió SQL explícito para las invariantes de inventario (ADR-2).
- **Bots, integraciones de correo y pasarelas** de ambos proyectos: fuera de alcance o prohibidas sin autorización.
