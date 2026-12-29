# Carta de Al Horno en la demo de Render (2026-12-19)

URL: https://al-horno-previa-mnnp.onrender.com. Código desplegado: `ad3d5e2`, en la rama `claude/ahp-002-plataforma`.

## Qué tiene la demo

- **Menú de la carta** (`docs/menu-al-horno.md`) en sus categorías: Crea tu pizza, Fusión, Especiales y Clásicas.
  - Son 13 pizzas en 4 tamaños: Personal (4 porciones, 16 cm), Pequeña (8, 27 cm), Mediana (12, 37 cm) y Familiar (16, 46 cm). Los precios son los de la carta, con IVA incluido.
  - Presidencia confirmó todos los nombres, ingredientes y precios.
- **16 ingredientes adicionales** con el precio de la carta: $0,35, $0,75, $1,50 o $2,00, según el tamaño.
- **«Crea tu pizza»:** en Vender hay que elegir exactamente 2 ingredientes incluidos (sin cargo) antes de agregarla; cada ingrediente adicional se cobra según el tamaño. Los incluidos salen en la comanda, en Cocina y en la factura («con jamón y champiñones») y descuentan inventario.
- **Domicilio:** se cobra automáticamente en cada pedido a domicilio. Caja escribe el valor (propuesto: $1,99, el de Contífico; se cambia en Configuración), nunca menos de $1,50, o marca «Domicilio sin costo». En la factura sale como «Servicio de entrega a domicilio». El producto «DOMICILIO» de Contífico ya no se muestra en Vender.
- **Caja tiene la pantalla de Cocina**, porque cocina solo tiene la impresora de comandas. Desde ahí confirma los cambios de pedido, marca «Al horno» y «Listo» y registra las mermas.
- **Horas de cada pedido:** creación, paso a preparación (cuando sale la comanda) y entrada al horno. Se ven en la ficha del pedido, en Cocina y en la cola de Caja.
- **Tiempo estimado: 10–25 minutos**, en el contador de la comanda y en el Tracker. Se cambia en Configuración.

## Qué sigue siendo de demostración

- Las recetas y los gramos de cada pizza, ingrediente, masa y empaque son ficticios. Sirven para que la demo pueda vender y descontar inventario.
- Los costos de los insumos y las existencias también son ficticios.
- Las fórmulas reales las define la propietaria con cocina.
- Los complementos (Pan de ajo) y las bebidas (gaseosa y agua) son de demostración: el menú de bebidas se definirá más adelante.
- La Pepperoni de demostración quedó desactivada, no borrada, porque no está en la carta.
- El extra «Queso extra» de demostración sigue activo.

## Cómo se cargó y cómo se verificó

1. **Migración 006, que no borra nada.** Agrega el diámetro y la Pequeña, y corrige las porciones. Los registros de Render muestran «migraciones al día (sin borrar nada)» y «la base ya tiene datos: se conservan».
2. **`scripts/cargar-carta-demo.ts`.** Usa solo la API y la Carga de datos, con vista previa, confirmación con reautenticación y auditoría. Se puede repetir sin duplicar.
3. **Pruebas antes de publicar:**
   - 120 de 120 unitarias y de integración;
   - 45 de 45 en el navegador;
   - un ensayo local sobre una base con 3 tamaños, como la de Render.
4. **Ventas reales en Render:** 52 de 52 (13 pizzas × 4 tamaños, «Crea tu pizza» con un ingrediente adicional). Cada pedido de prueba se anuló enseguida.
5. **Caja en Render:** creó un pedido y lo pasó «Al horno» desde Cocina. Se vieron las tres horas y el contador «/ 10–25 min». El pedido de prueba se anuló.

Capturas: `docs/capturas/carta/carta-vender.png` y `docs/capturas/carta/caja-cocina.png`.
