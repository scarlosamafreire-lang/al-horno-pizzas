-- AHP-004 §3 a §5: edición controlada de pedidos, devoluciones parciales, reembolsos parciales y registro de importaciones.
-- Migración NO destructiva: solo agrega tablas, columnas, valores permitidos y disparadores. No borra ni reescribe datos.

-- ───────────── §3 Edición de pedidos ─────────────
-- revision: número de versión comercial del pedido (1 = como se creó). Es distinto de «version», que es el contador de
-- concurrencia optimista y sube con cada cambio de estado. revision_cocina: última revisión que cocina confirmó haber leído.
alter table pedidos add column revision int not null default 1 check (revision >= 1);
alter table pedidos add column revision_cocina int not null default 1 check (revision_cocina >= 1);
alter table pedidos add constraint revision_cocina_valida check (revision_cocina <= revision);

-- Fotografía INMUTABLE de cada versión: líneas, totales y cambios respecto de la anterior. La versión 1 se guarda al editar
-- por primera vez (es el pedido original). Las líneas vigentes siguen en pedido_items; el historial vive aquí.
create table pedido_versiones (
  id bigserial primary key,
  pedido_id uuid not null references pedidos(id),
  revision int not null check (revision >= 1),
  en timestamptz not null default now(),
  usuario_id uuid references usuarios(id),
  actor text not null,
  motivo text not null check (length(motivo) >= 3),
  estado_pedido text not null,                   -- estado del pedido al momento del cambio (p. ej. en_preparacion)
  items jsonb not null,                          -- líneas vigentes DESPUÉS de este cambio
  totales jsonb not null,                        -- subtotal, descuento, envío y total de esta versión
  cambios jsonb not null default '[]'::jsonb,    -- [{tipo: agregado|retirado|modificado, descripcion, antes, despues}]
  diferencia_centavos bigint not null default 0, -- total de esta versión − total de la anterior
  insumos jsonb not null default '{}'::jsonb,    -- consumo adicional y destino de lo retirado (merma o recuperación)
  unique (pedido_id, revision)
);
create trigger pedido_versiones_inmutables before update or delete on pedido_versiones for each row execute function bitacora_inmutable();

-- ───────────── §4 Devoluciones y reembolsos ─────────────
-- Nuevos orígenes de merma. «modificacion» y «devolucion» documentan el desperdicio de productos ya preparados: su costo
-- YA está en el costo de venta del pedido (consumo del kardex), por eso Finanzas los muestra aparte y no los resta dos veces.
alter table mermas drop constraint mermas_origen_check;
alter table mermas add constraint mermas_origen_check check (origen in ('operativa','vencimiento','cancelacion','modificacion','devolucion'));

create table devoluciones (
  id uuid primary key default gen_random_uuid(),
  numero serial unique,
  pedido_id uuid not null references pedidos(id),
  tipo text not null check (tipo in ('total','parcial')),
  motivo text not null check (length(motivo) >= 5),
  destino_insumos text not null check (destino_insumos in ('merma','recuperado')),
  valor_centavos bigint not null check (valor_centavos >= 0),        -- valor comercial de lo devuelto (IVA incluido)
  reembolso_centavos bigint not null default 0 check (reembolso_centavos >= 0 and reembolso_centavos <= valor_centavos),
  sin_reembolso_motivo text,                                          -- obligatorio si se devuelve menos que el valor
  comprobante_id uuid references comprobantes(id),                    -- nota de crédito (simulada en esta fase)
  tratamiento_fiscal text not null check (tratamiento_fiscal in ('sin_comprobante','nota_credito','interno_consumidor_final','plataforma')),
  creado_por uuid not null references usuarios(id),
  turno_id uuid references turnos_caja(id),
  creado_en timestamptz not null default now(),
  clave_idempotencia text unique,
  check (reembolso_centavos = valor_centavos or sin_reembolso_motivo is not null)
);
create index devoluciones_pedido on devoluciones(pedido_id);

create table devolucion_items (
  devolucion_id uuid not null references devoluciones(id),
  pedido_item_id uuid not null references pedido_items(id),
  cantidad int not null check (cantidad > 0),
  valor_centavos bigint not null check (valor_centavos >= 0),
  primary key (devolucion_id, pedido_item_id)
);

-- Una línea no se devuelve más veces que las unidades vendidas (defensa en la base, además del bloqueo del pedido).
create function devolucion_cantidad_valida() returns trigger language plpgsql as $$
declare v_vendida int; v_devuelta int;
begin
  select cantidad into v_vendida from pedido_items where id = new.pedido_item_id for update;
  select coalesce(sum(cantidad), 0) into v_devuelta from devolucion_items where pedido_item_id = new.pedido_item_id;
  if v_devuelta + new.cantidad > v_vendida then
    raise exception 'Se devolverían % de % unidades vendidas', v_devuelta + new.cantidad, v_vendida using errcode = '23514', constraint = 'devolucion_excede_vendido';
  end if;
  return new;
end $$;
create trigger devolucion_items_tope before insert on devolucion_items for each row execute function devolucion_cantidad_valida();

-- Reembolso PARCIAL o total de un pago. Un pago nunca devuelve más de lo que se cobró con él.
create table reembolsos (
  id uuid primary key default gen_random_uuid(),
  pago_id uuid not null references pagos(id),
  pedido_id uuid not null references pedidos(id),
  devolucion_id uuid references devoluciones(id),
  metodo text not null check (metodo in ('efectivo','transferencia','tarjeta')),
  monto_centavos bigint not null check (monto_centavos > 0),
  referencia text,                                                     -- referencia bancaria o de voucher de anulación
  motivo text not null check (length(motivo) >= 4),
  turno_id uuid references turnos_caja(id),
  usuario_id uuid not null references usuarios(id),
  en timestamptz not null default now(),
  clave_idempotencia text unique,
  check (metodo = 'efectivo' or referencia is not null)
);
create index reembolsos_pedido on reembolsos(pedido_id);
create index reembolsos_pago on reembolsos(pago_id);

create function reembolso_tope() returns trigger language plpgsql as $$
declare v_pago bigint; v_estado text; v_previo bigint;
begin
  select monto_centavos, estado into v_pago, v_estado from pagos where id = new.pago_id for update;
  if v_estado <> 'confirmado' then raise exception 'Solo se reembolsa un pago confirmado' using errcode = '23514', constraint = 'reembolso_pago_no_confirmado'; end if;
  select coalesce(sum(monto_centavos), 0) into v_previo from reembolsos where pago_id = new.pago_id;
  if v_previo + new.monto_centavos > v_pago then
    raise exception 'El reembolso (% + %) supera lo cobrado con ese pago (%)', v_previo, new.monto_centavos, v_pago using errcode = '23514', constraint = 'reembolso_excede_pago';
  end if;
  return new;
end $$;
create trigger reembolsos_tope before insert on reembolsos for each row execute function reembolso_tope();

-- Neto cobrado por pedido: pagos confirmados menos reembolsos parciales. (Un pago «revertido» por el flujo anterior de
-- reembolso total ya no cuenta como confirmado.)
create view pedido_saldos as
  select p.id pedido_id, p.total_centavos,
         coalesce((select sum(pg.monto_centavos) from pagos pg where pg.pedido_id = p.id and pg.estado = 'confirmado'), 0)
       - coalesce((select sum(r.monto_centavos) from reembolsos r join pagos pg on pg.id = r.pago_id where r.pedido_id = p.id and pg.estado = 'confirmado'), 0) cobrado_neto_centavos,
         coalesce((select sum(d.valor_centavos) from devoluciones d where d.pedido_id = p.id), 0) devuelto_centavos
  from pedidos p;

-- ───────────── §5 Caja ─────────────
-- Arqueo por denominaciones (opcional) guardado con el cierre.
alter table turnos_caja add column arqueo jsonb;

-- ───────────── §8 Importaciones ─────────────
-- Registro de cada carga confirmada: quién, cuándo, qué archivo (huella), qué origen declaró y el resultado.
create table importaciones (
  id uuid primary key default gen_random_uuid(),
  tipo text not null,
  origen text not null check (origen in ('demo','propietaria')),
  archivo_sha256 text not null,
  filas int not null,
  resultado jsonb not null,
  usuario_id uuid not null references usuarios(id),
  en timestamptz not null default now()
);
create trigger importaciones_inmutables before update or delete on importaciones for each row execute function bitacora_inmutable();
