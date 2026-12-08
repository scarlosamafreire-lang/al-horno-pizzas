# Al Horno Pizzas

Plataforma propia de gestión para la pizzería Al Horno. Incluye:
- POS y caja, pedidos, cocina (KDS), despacho y Al Horno Tracker
- Menú y recetas versionadas, inventario por lotes y compras
- Finanzas, facturación electrónica SRI propia, clientes, usuarios y auditoría

**Estado:** versión local funcional v0.1 (AHP-002) con datos **ficticios**.
- No está desplegada ni lista para producción.
- Las integraciones (WhatsApp, PedidosYa, Uber Eats, SRI, banco) están desactivadas.
- El diseño es provisional hasta recibir la marca del negocio.

- Empezar por: [docs/entrega.md](docs/entrega.md)
- Arranque local: [docs/manual.md](docs/manual.md)
- Directivas: [AHP-001](docs/directiva-ahp-001.md), [AHP-002](docs/directiva-ahp-002.md) y [CLAUDE.md](CLAUDE.md)

Stack: Next.js 16, React 19, TypeScript, PostgreSQL 16 y Tailwind 4. Pruebas con Vitest y Playwright.

```bash
npm ci && npm run db:reset && npm run dev
```
