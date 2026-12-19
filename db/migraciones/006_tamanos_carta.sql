-- Tamaños de la carta de Al Horno (docs/menu-al-horno.md): Personal 4 porciones 16 cm, Pequeña 8 · 27 cm,
-- Mediana 12 · 37 cm y Familiar 16 · 46 cm.
-- Migración NO destructiva: agrega el diámetro, corrige porciones y orden de los tamaños existentes y agrega la Pequeña.
-- Los pedidos anteriores conservan su tamaño (misma fila, mismo id); solo cambian las porciones informativas.
-- En una base vacía no inserta nada: la semilla o la configuración crean los tamaños.

alter table tamanos add column diametro_cm int check (diametro_cm between 10 and 80);

update tamanos set nombre = 'Personal', porciones = 4,  diametro_cm = 16, orden = 1 where codigo = 'P';
update tamanos set nombre = 'Mediana',  porciones = 12, diametro_cm = 37, orden = 3 where codigo = 'M';
update tamanos set nombre = 'Familiar', porciones = 16, diametro_cm = 46, orden = 4 where codigo = 'F';

insert into tamanos (codigo, nombre, porciones, diametro_cm, orden)
select 'PQ', 'Pequeña', 8, 27, 2
where exists (select 1 from tamanos) and not exists (select 1 from tamanos where codigo = 'PQ');
