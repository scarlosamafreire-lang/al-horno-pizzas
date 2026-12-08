-- AHP-003 §3: conciliación sin doble registro y liquidaciones con reporte de la plataforma.
-- Un movimiento bancario concilia UNA sola cosa y cada pago/liquidación se concilia con UN solo movimiento.
create unique index movimientos_bancarios_conciliacion_unica on movimientos_bancarios(conciliado_con) where conciliado_con is not null;
-- Lo que informa el reporte oficial de la plataforma frente a lo que registra el sistema; diferencias para revisar.
alter table liquidaciones add column venta_bruta_reportada_centavos bigint;
alter table liquidaciones add column diferencias jsonb not null default '{}'::jsonb;
alter table liquidaciones add column parcial boolean not null default false;
-- comisión REAL asignada a cada pedido (reparto proporcional de la comisión del reporte); evita duplicar estimadas
alter table liquidacion_pedidos add column comision_centavos bigint not null default 0;
