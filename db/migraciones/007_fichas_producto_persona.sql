-- Fichas de producto y de persona como en Contífico (sistema que Al Horno quiere reemplazar).
-- Migración NO destructiva: solo agrega columnas con valores por defecto e índices. No borra ni reescribe datos.

-- ───────────── Producto ─────────────
-- codigo_auxiliar: el código que tenía el producto en Contífico (u otro sistema), para conciliar el histórico.
-- unidad: unidad de venta (unidad, porción, litro…). mostrar_pos: aparece en Vender (un producto puede estar activo y
-- venderse solo por plataformas o por WhatsApp). El % de IVA ya existía como iva_codigo (catálogo del SRI).
alter table productos add column codigo_auxiliar text check (codigo_auxiliar is null or length(codigo_auxiliar) between 1 and 40);
alter table productos add column codigo_barras text check (codigo_barras is null or codigo_barras ~ '^[0-9A-Za-z-]{4,40}$');
alter table productos add column unidad text not null default 'unidad' check (length(unidad) between 1 and 30);
alter table productos add column mostrar_pos boolean not null default true;
-- sin_inventario: servicio o cargo que se cobra pero no gasta insumos (domicilio; la caja que se cobra aparte, porque la caja
-- física ya la descuenta la receta de empaque de la pizza). Se vende sin receta.
alter table productos add column sin_inventario boolean not null default false;
create unique index productos_codigo_auxiliar on productos (lower(codigo_auxiliar)) where codigo_auxiliar is not null;
create unique index productos_codigo_barras on productos (codigo_barras) where codigo_barras is not null;

-- ───────────── Persona (cliente) ─────────────
-- tipo_identificacion/identificacion sigue siendo la identificación PRINCIPAL (la que va en la factura).
-- ruc_adicional: el RUC de una persona natural cuya identificación principal es la cédula (Contífico guarda ambos).
-- identificacion_por_revisar: la identificación no pasó la validación del dígito verificador al importarla; no se puede
-- facturar con ella hasta corregirla (la validación de la factura lo impide igualmente).
alter table clientes add column tipo_persona text not null default 'natural' check (tipo_persona in ('natural', 'juridica'));
alter table clientes add column nombre_comercial text not null default '' check (length(nombre_comercial) <= 120);
alter table clientes add column ruc_adicional text check (ruc_adicional is null or ruc_adicional ~ '^[0-9]{13}$');
alter table clientes add column es_extranjero boolean not null default false;
alter table clientes add column es_proveedor boolean not null default false;
alter table clientes add column es_empleado boolean not null default false;
alter table clientes add column identificacion_por_revisar boolean not null default false;
alter table clientes add column activo boolean not null default true;
alter table clientes add column origen text not null default 'sistema' check (origen in ('sistema', 'contifico', 'factura', 'importacion'));
create index clientes_identificacion on clientes (identificacion) where identificacion is not null;
create index clientes_nombre on clientes (lower(nombre));
