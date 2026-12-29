# Respaldo y reconstrucción de la demo de Render

## Situación (2026-12-28)

- La demo usa la base **gratuita** de Render `al-horno-previa-bd-mnnp`, creada el 2026-12-09, que **caduca el 2027-01-08**. Al caducar, Render la elimina con todo su contenido.
- Esa base **no se puede respaldar con una copia directa**, por tres motivos:
  - Render no permite exportar bases del plan gratuito: la API responde «database is a free tier database».
  - La base no acepta conexiones externas (su lista de IP permitidas está vacía, como debe estar).
  - Abrir esa lista para sacar la copia es un cambio de seguridad en Render que requiere autorización expresa.
- **No hay datos reales que perder.** Todo lo que contiene la base es ficticio o se puede regenerar:
  - la carta real (`docs/menu-al-horno.md`) la carga `scripts/cargar-carta-demo.ts`;
  - los pedidos, ventas y movimientos son de demostración;
  - las cuentas y su contraseña viven en las variables del servicio de Render (`AHP_CLAVE_DEMO`), no en la base.

## Reconstrucción (si la base caduca o se pierde)

Se ensayó completa el 2026-12-28 sobre una base vacía, con el mismo arranque que Render (resultado al final).

1. **En Render:** crear una base PostgreSQL nueva y asignar su `DATABASE_URL_MIGRACION` (la cadena interna) al servicio `al-horno-previa-mnnp`.
   - Si es gratuita, vuelve a caducar en 30 días. Para operar hace falta un plan de pago con respaldos, que requiere autorización.
   - No cambiar `AHP_CLAVE_DEMO`, `AHP_SECRETO_SESION`, `AHP_LLAVE_RESPALDO` ni `AHP_CLAVE_ROL_APP`: así se mantienen la URL, las cuentas y la contraseña.
2. **Desplegar** el último commit de la rama `claude/ahp-002-plataforma`. Al arrancar, el servicio:
   - aplica las migraciones;
   - crea el rol de aplicación;
   - carga la semilla ficticia, con los 4 tamaños de la carta y el tiempo estimado de 10–25 min. Solo lo hace porque la base está vacía.
3. **Opcional, para una reunión: cargar el escenario de demostración.** Va antes de la carta, porque usa productos de demostración que la carta desactiva.

   ```bash
   AHP_ESCENARIO_DEMO=si AHP_URL=https://al-horno-previa-mnnp.onrender.com AHP_CLAVE_DEMO=… npx tsx scripts/escenario-demo.ts
   ```

4. **Cargar la carta con los precios de Contífico.** También carga las bebidas, los complementos, las cajas cobradas y el domicilio, y desactiva la Pepperoni y los demás productos de demostración que no están en la carta:

   ```bash
   AHP_CARGAR_CARTA=si AHP_URL=https://al-horno-previa-mnnp.onrender.com AHP_CLAVE_DEMO=… npx tsx scripts/cargar-carta-demo.ts
   ```

5. **Personas:** los clientes reales de Contífico **no** se cargan en la demo. Se cargan en el sistema definitivo con «Carga de datos → Personas».
6. **Verificar.** Esperar 5 minutos después de los pasos 3 y 4, porque el sistema admite 5 reautenticaciones cada 5 minutos por usuario. Luego:

   ```bash
   AHP_VERIFICAR_URL=https://al-horno-previa-mnnp.onrender.com AHP_CLAVE_PRUEBA=… npx tsx scripts/verificar-previsualizacion.ts
   ```

La contraseña (`…`) es el valor de `AHP_CLAVE_DEMO` en Render. Se pasa por variable de entorno y nunca se escribe en archivos ni en el chat.

## Para operar con datos reales

Una base con datos reales del negocio no puede depender de esta reconstrucción. Necesita:

- un plan de pago con respaldos automáticos del proveedor;
- el respaldo cifrado propio (`npm run respaldo:crear`, AES-256-GCM, probado con simulacro de restauración);
- la llave custodiada por la propietaria y una copia externa.

Ver `docs/riesgos-y-pendientes.md` (P11) y `docs/presupuesto.md`.

## Ensayo de reconstrucción (2026-12-28)

- **Entorno:** base vacía en un PostgreSQL 16 local con dueño y rol de aplicación separados, igual que en Render. Arranque con `scripts/iniciar-previsualizacion.sh` y las variables de `render.yaml`. Código de la rama a la fecha.
- **Arranque:** «base vacía: semilla FICTICIA cargada».
- **Carta:** 13 pizzas creadas o actualizadas, 16 ingredientes adicionales y 108 recetas de demostración aprobadas. Las 13 pizzas quedaron con fórmula completa en los 4 tamaños.
- **Escenario de demostración:** completo.
- **Pepperoni de demostración:** desactivada.
- **Verificación con inicio de sesión: 36 de 36.** Faltan las 2 comprobaciones de HTTPS, que solo aplican en Render. Incluye:
  - los 6 roles, con caja en 11 secciones;
  - los 18 reportes;
  - edición, cocina, devoluciones y caja;
  - el circuito completo.
