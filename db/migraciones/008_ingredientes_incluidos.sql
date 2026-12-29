-- «Crea tu pizza»: el precio incluye N ingredientes a elección (la carta: 2). Se guardan en la línea del pedido junto a los
-- extras, marcados como incluidos y con precio 0; descuentan inventario con la receta del ingrediente adicional.
-- Migración NO destructiva: solo agrega una columna con valor por defecto 0 (ningún producto existente cambia).
alter table productos add column ingredientes_incluidos smallint not null default 0 check (ingredientes_incluidos between 0 and 4);
