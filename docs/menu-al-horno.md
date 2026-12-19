# Menú real de Al Horno Pizzas

Fuente: fotos de la carta impresa enviadas por Presidencia el 2026-12-19. Presidencia confirmó que esta es la información que debe tener el menú del sistema. Precios en USD.

**Por confirmar** con el negocio: los datos marcados con **(?)**, porque en la foto están borrosos; si los precios incluyen IVA; y si hay bebidas o complementos (no aparecen en la carta).

## Tamaños

| Tamaño | Porciones | Diámetro | Precio de «Crea tu pizza» | Ingrediente adicional |
|---|---|---|---|---|
| Personal | 4 | 16 cm | $3,00 | +$0,35 |
| Pequeña | 8 | 27 cm | $6,00 | +$0,75 |
| Mediana | 12 | 37 cm | $12,00 | +$1,50 |
| Familiar | 16 | 46 cm | $16,00 | +$2,00 |

## Crea tu pizza

El precio del tamaño incluye queso mozzarella y **2 ingredientes a elección**. Cada ingrediente adicional se cobra según el tamaño (tabla anterior).

Ingredientes: jamón, salame, pepperoni, tocino, cheddar, carne, pollo, chorizo, aceitunas, salsa BBQ, maíz dulce, piña, champiñones, pimiento, cebolla, tomate.

## Sugerencias

Precios en Personal / Pequeña / Mediana / Familiar.

| Categoría | Pizza | Ingredientes | Precios |
|---|---|---|---|
| Fusión | Americana | Pomodoro, mozzarella suizo, jamón, pepperoni y tocino | 3,25 / 6,50 / 13,50 / 17,50 |
| Fusión | Hawaiana | Pomodoro, mozzarella suizo, jamón y piña | 3,00 / 6,00 / 12,00 / 16,00 |
| Fusión | Mexicana | Pomodoro, mozzarella suizo, chili con carne, pico de gallo y nachos **(?)** | 3,50 / 7,00 / 14,00 / 18,00 **(?)** |
| Fusión | Fugazza **(?)** | Pomodoro, mozzarella suizo, tomate, cebolla y orégano **(?)** | 3,00 / 6,00 / 12,00 / 16,00 **(?)** |
| Especiales | Pollo BBQ | Pomodoro, mozzarella, cebolla, pollo, champiñones y salsa BBQ | 3,25 / 6,50 **(?)** / 13,50 / 17,50 |
| Especiales | Carne BBQ | Pomodoro, mozzarella, cebolla, carne de res, tocino y salsa BBQ | 3,25 / 6,50 / 13,50 / 17,50 |
| Especiales | Campestre | Pomodoro, mozzarella suizo, champiñones, chorizo, pimientos y maíz dulce | 3,25 / 6,50 / 13,50 / 17,50 |
| Especiales | Suprema | Pomodoro, mozzarella, jamón, chorizo, tocino ahumado, cebolla, champiñón, pimientos y topping de queso cheddar | 3,75 / 7,50 / 15,00 / 20,00 |
| Clásicas | Ranchera | Pomodoro, mozzarella suizo, salame ahumado y chorizo ranchero | 3,00 / 6,00 / 12,00 / 16,00 |
| Clásicas | Mozzarella | Pomodoro, doble mozzarella suizo, albahaca y orégano | 3,00 / 6,00 / 12,00 / 16,00 |
| Clásicas | Vegetariana | Pomodoro, mozzarella, cebolla, pimientos, champiñones, aceitunas y tomate | 3,50 / 7,00 / 14,00 / 18,00 |
| Clásicas | Margarita | Pomodoro, mozzarella suizo, tomate, aceitunas verdes y orégano | 3,00 / 6,00 / 12,00 / 16,00 |

## Diferencias con el sistema actual (v0.3)

| La carta pide | El sistema hoy | Qué hace falta |
|---|---|---|
| 4 tamaños: Personal (4), Pequeña (8), Mediana (12) y Familiar (16), con su diámetro | 3 tamaños de demostración: Personal (4), Mediana (6) y Familiar (8). Sin diámetro y sin pantalla para gestionarlos | Gestión de tamaños y migración de los existentes sin alterar pedidos anteriores |
| «Crea tu pizza» con 2 ingredientes incluidos a elección | No existe el concepto de ingredientes incluidos a elección | Una selección obligatoria de 2 ingredientes, sin cargo, que descuente inventario y salga en la comanda |
| 16 ingredientes adicionales, con precio según el tamaño | Los extras tienen precio por tamaño, pero solo hay 3 de demostración y no se pueden cargar por archivo | Cargar los 16 y añadir la plantilla de extras |
| Recetas de cada pizza por tamaño | Recetas ficticias | Gramos por tamaño de cada ingrediente, que debe dar cocina. Sin ellos no hay costo ni disponibilidad reales |
