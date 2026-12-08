-- Al Horno Pizzas — esquema inicial (AHP-002).
-- Convenciones: importes de venta en centavos enteros (bigint); cantidades de insumos en numeric(14,3) en la unidad
-- base del insumo (g, ml o und); costos unitarios en centavos con 6 decimales (numeric(18,6)).
-- Invariantes en la base: stock nunca negativo, reservado nunca mayor que la existencia, una comanda lógica por pedido,
-- un pedido externo por (canal, local, id externo), referencias bancarias no reutilizables, secuenciales únicos.

-- ───────────────────────── Seguridad y auditoría ─────────────────────────
create table usuarios (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  nombre text not null check (length(nombre) between 2 and 120),
  rol text not null check (rol in ('propietaria','administracion','caja','cocina','despacho','consulta')),
  clave_hash text not null,
  activo boolean not null default true,
  debe_cambiar_clave boolean not null default false,
  delegado_recetas boolean not null default false,   -- delegado autorizado por la propietaria para fórmulas
  sesion_version int not null default 1,
  intentos_fallidos int not null default 0,
  bloqueado_hasta timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table sesiones (
  id text primary key,                         -- sha256 del token (el token en claro solo vive en la cookie)
  usuario_id uuid not null references usuarios(id) on delete cascade,
  sesion_version int not null,
  creada_en timestamptz not null default now(),
  expira_en timestamptz not null,
  ultimo_uso timestamptz not null default now(),
  ip text,
  agente text,
  revocada_en timestamptz
);
create index sesiones_usuario on sesiones(usuario_id);

create table intentos_ingreso (
  id bigserial primary key,
  email text not null,
  ip text,
  exito boolean not null,
  en timestamptz not null default now()
);
create index intentos_ingreso_ip on intentos_ingreso(ip, en);

create table limites_solicitud (
  clave text primary key,
  ventana_inicio timestamptz not null,
  conteo int not null
);

create table bitacora (
  id bigserial primary key,
  en timestamptz not null default now(),
  usuario_id uuid references usuarios(id),
  actor text not null,                          -- usuario, sistema, bot, integración
  accion text not null,
  entidad text not null,
  entidad_id text,
  datos jsonb not null default '{}'::jsonb,
  ip text
);
create index bitacora_entidad on bitacora(entidad, entidad_id);
create index bitacora_en on bitacora(en desc);

-- La bitácora es de solo inserción.
create function bitacora_inmutable() returns trigger language plpgsql as $$
begin raise exception 'La bitácora no se modifica ni se borra'; end $$;
create trigger bitacora_sin_cambios before update or delete on bitacora for each row execute function bitacora_inmutable();

create table configuracion (
  clave text primary key,
  valor jsonb not null,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references usuarios(id)
);

-- ───────────────────────── Menú ─────────────────────────
create table categorias (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  tipo text not null check (tipo in ('pizza','complemento','bebida','combo')),
  orden int not null default 0
);

create table tamanos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nombre text not null,
  porciones int not null check (porciones > 0),
  orden int not null default 0
);

create table masas (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nombre text not null,
  activa boolean not null default true
);

create table productos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^[A-Z0-9-]{2,25}$'),
  nombre text not null,
  descripcion text not null default '',
  categoria_id uuid not null references categorias(id),
  usa_tamano boolean not null default true,      -- pizzas: sí; bebidas: no (tamaño único)
  usa_masa boolean not null default false,
  admite_extras boolean not null default false,
  iva_codigo text not null default '4',           -- catálogo SRI; se confirma en configuración fiscal
  activo boolean not null default true,
  orden int not null default 0,
  creado_en timestamptz not null default now()
);

-- Precio por producto y tamaño (tamano_id nulo = tamaño único). El precio incluye IVA.
create table precios (
  id uuid primary key default gen_random_uuid(),
  producto_id uuid not null references productos(id) on delete cascade,
  tamano_id uuid references tamanos(id),
  precio_centavos bigint not null check (precio_centavos > 0),
  unique nulls not distinct (producto_id, tamano_id)
);

create table extras (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nombre text not null,
  activo boolean not null default true
);
create table extra_precios (
  extra_id uuid not null references extras(id) on delete cascade,
  tamano_id uuid not null references tamanos(id),
  precio_centavos bigint not null check (precio_centavos >= 0),
  primary key (extra_id, tamano_id)
);

-- ───────────────────────── Insumos e inventario ─────────────────────────
create table insumos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nombre text not null,
  unidad text not null check (unidad in ('g','ml','und')),
  tipo text not null default 'ingrediente' check (tipo in ('ingrediente','empaque','bebida')),
  stock_minimo numeric(14,3) not null default 0 check (stock_minimo >= 0),
  existencia numeric(14,3) not null default 0,
  reservado numeric(14,3) not null default 0,
  costo_promedio numeric(18,6),                   -- centavos por unidad base; null = costo pendiente
  activo boolean not null default true,
  version int not null default 1,
  constraint stock_no_negativo check (existencia >= 0),
  constraint reservado_valido check (reservado >= 0 and reservado <= existencia)
);

create table proveedores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  ruc text,
  contacto text,
  telefono text,
  email text,
  notas text not null default '',
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

create table compras (
  id uuid primary key default gen_random_uuid(),
  numero serial unique,
  proveedor_id uuid not null references proveedores(id),
  estado text not null default 'borrador' check (estado in ('borrador','enviada','recibida_parcial','recibida','anulada')),
  documento_proveedor text,                       -- número de factura del proveedor
  notas text not null default '',
  total_centavos bigint not null default 0,
  creado_por uuid references usuarios(id),
  creado_en timestamptz not null default now(),
  recibido_en timestamptz
);
create table compra_items (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null references compras(id) on delete cascade,
  insumo_id uuid not null references insumos(id),
  cantidad numeric(14,3) not null check (cantidad > 0),
  costo_total_centavos bigint not null check (costo_total_centavos >= 0),
  cantidad_recibida numeric(14,3) not null default 0 check (cantidad_recibida >= 0)
);

create table lotes (
  id uuid primary key default gen_random_uuid(),
  insumo_id uuid not null references insumos(id),
  codigo text not null,
  cantidad_inicial numeric(14,3) not null check (cantidad_inicial > 0),
  disponible numeric(14,3) not null check (disponible >= 0),
  costo_unitario numeric(18,6) not null check (costo_unitario >= 0),
  caduca_en date,
  recibido_en timestamptz not null default now(),
  compra_id uuid references compras(id),
  unique (insumo_id, codigo)
);
create index lotes_fefo on lotes(insumo_id, caduca_en nulls last, recibido_en) where disponible > 0;

create table kardex (
  id bigserial primary key,
  en timestamptz not null default now(),
  insumo_id uuid not null references insumos(id),
  lote_id uuid references lotes(id),
  tipo text not null check (tipo in ('compra','consumo','merma','ajuste_entrada','ajuste_salida','recuperacion','inicial')),
  cantidad numeric(14,3) not null check (cantidad <> 0),   -- con signo: + entra, − sale
  costo_unitario numeric(18,6),
  existencia_despues numeric(14,3) not null,
  pedido_id uuid,
  motivo text not null default '',
  usuario_id uuid references usuarios(id),
  clave_idempotencia text unique
);
create index kardex_insumo on kardex(insumo_id, en);
create table mermas (
  id uuid primary key default gen_random_uuid(),
  en timestamptz not null default now(),
  insumo_id uuid not null references insumos(id),
  cantidad numeric(14,3) not null check (cantidad > 0),
  costo_centavos numeric(18,6),
  origen text not null check (origen in ('operativa','vencimiento','cancelacion')),
  motivo text not null check (length(motivo) >= 3),
  pedido_id uuid,
  usuario_id uuid references usuarios(id)
);
create trigger kardex_sin_cambios before update or delete on kardex for each row execute function bitacora_inmutable();

-- ───────────────────────── Recetas (fórmulas de la propietaria) ─────────────────────────
-- Una receta pertenece a un objetivo: pizza/producto por tamaño, masa por tamaño, extra por tamaño,
-- empaque por tamaño y modalidad, o subreceta (masa madre, salsa base…) con rendimiento.
create table recetas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  clase text not null check (clase in ('producto','masa','extra','empaque','subreceta')),
  producto_id uuid references productos(id),
  masa_id uuid references masas(id),
  extra_id uuid references extras(id),
  tamano_id uuid references tamanos(id),
  modalidad text check (modalidad in ('para_llevar','servir','retirar','domicilio')),
  creado_en timestamptz not null default now(),
  constraint objetivo_valido check (
    (clase = 'producto' and producto_id is not null and masa_id is null and extra_id is null) or
    (clase = 'masa' and masa_id is not null and tamano_id is not null and producto_id is null and extra_id is null) or
    (clase = 'extra' and extra_id is not null and tamano_id is not null and producto_id is null and masa_id is null) or
    (clase = 'empaque' and tamano_id is not null and modalidad is not null and producto_id is null and masa_id is null and extra_id is null) or
    (clase = 'subreceta' and producto_id is null and masa_id is null and extra_id is null and tamano_id is null)
  )
);
create unique index recetas_objetivo on recetas (clase, coalesce(producto_id::text,''), coalesce(masa_id::text,''), coalesce(extra_id::text,''), coalesce(tamano_id::text,''), coalesce(modalidad,'')) where clase <> 'subreceta';
create unique index recetas_subreceta_nombre on recetas (lower(nombre)) where clase = 'subreceta';

create table receta_versiones (
  id uuid primary key default gen_random_uuid(),
  receta_id uuid not null references recetas(id) on delete cascade,
  version int not null,
  estado text not null default 'borrador' check (estado in ('borrador','aprobada','archivada')),
  rendimiento numeric(14,3) not null default 1 check (rendimiento > 0),  -- subrecetas: cantidad producida en unidad base
  rendimiento_unidad text not null default 'und' check (rendimiento_unidad in ('g','ml','und')),
  notas text not null default '',
  creado_por uuid references usuarios(id),
  creado_en timestamptz not null default now(),
  aprobado_por uuid references usuarios(id),
  aprobado_en timestamptz,
  unique (receta_id, version)
);
-- Solo una versión aprobada vigente por receta.
create unique index receta_una_aprobada on receta_versiones(receta_id) where estado = 'aprobada';

create table receta_componentes (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references receta_versiones(id) on delete cascade,
  insumo_id uuid references insumos(id),
  subreceta_id uuid references recetas(id),
  cantidad numeric(14,3) not null check (cantidad > 0),
  merma_pct numeric(5,2) not null default 0 check (merma_pct >= 0 and merma_pct < 100),
  constraint un_origen check ((insumo_id is null) <> (subreceta_id is null))
);

-- Una versión aprobada no se modifica (se crea otra).
create function receta_aprobada_inmutable() returns trigger language plpgsql as $$
declare v_estado text;
begin
  select estado into v_estado from receta_versiones where id = coalesce(new.version_id, old.version_id);
  if v_estado <> 'borrador' then raise exception 'La versión % de la receta no es un borrador; crea una nueva versión', coalesce(new.version_id, old.version_id); end if;
  return coalesce(new, old);
end $$;
create trigger componentes_solo_borrador before insert or update or delete on receta_componentes for each row execute function receta_aprobada_inmutable();

-- ───────────────────────── Clientes / CRM ─────────────────────────
create table clientes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  telefono text unique,
  email text,
  tipo_identificacion text check (tipo_identificacion in ('cedula','ruc','pasaporte')),
  identificacion text,
  direccion text not null default '',
  consentimiento_marketing boolean not null default false,
  consentimiento_en timestamptz,
  notas text not null default '',
  creado_en timestamptz not null default now()
);

create table promociones (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^[A-Z0-9]{3,20}$'),
  descripcion text not null,
  tipo text not null check (tipo in ('porcentaje','monto')),
  valor bigint not null check (valor > 0),       -- porcentaje entero o centavos
  minimo_centavos bigint not null default 0,
  inicia_en date not null,
  termina_en date not null,
  usos_maximos int,
  usos int not null default 0,
  activa boolean not null default true,
  check (termina_en >= inicia_en),
  check (tipo <> 'porcentaje' or valor <= 100),
  check (usos_maximos is null or usos <= usos_maximos)
);

create table campanas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  segmento text not null,
  mensaje text not null,
  estado text not null default 'borrador' check (estado in ('borrador','lista_para_aprobar')),
  destinatarios int not null default 0,
  creado_por uuid references usuarios(id),
  creado_en timestamptz not null default now()
);

-- ───────────────────────── Caja ─────────────────────────
create table turnos_caja (
  id uuid primary key default gen_random_uuid(),
  numero serial unique,
  abierto_por uuid not null references usuarios(id),
  abierto_en timestamptz not null default now(),
  fondo_inicial_centavos bigint not null check (fondo_inicial_centavos >= 0),
  estado text not null default 'abierto' check (estado in ('abierto','cerrado')),
  cerrado_por uuid references usuarios(id),
  cerrado_en timestamptz,
  efectivo_contado_centavos bigint,
  efectivo_esperado_centavos bigint,
  diferencia_centavos bigint,
  resumen jsonb,
  observaciones text not null default ''
);
create unique index un_turno_abierto on turnos_caja((true)) where estado = 'abierto';

create table movimientos_caja (
  id uuid primary key default gen_random_uuid(),
  turno_id uuid not null references turnos_caja(id),
  tipo text not null check (tipo in ('venta','retiro','ingreso','gasto','reembolso')),
  metodo text not null check (metodo in ('efectivo','transferencia','tarjeta','plataforma')),
  monto_centavos bigint not null check (monto_centavos > 0),
  concepto text not null,
  pedido_id uuid,
  pago_id uuid,
  usuario_id uuid not null references usuarios(id),
  en timestamptz not null default now()
);

-- ───────────────────────── Pedidos ─────────────────────────
create sequence pedidos_numero_seq;
create table pedidos (
  id uuid primary key default gen_random_uuid(),
  numero int not null unique default nextval('pedidos_numero_seq'),
  canal text not null check (canal in ('mostrador','whatsapp','pedidosya','ubereats')),
  modalidad text not null check (modalidad in ('para_llevar','servir','retirar','domicilio')),
  estado text not null check (estado in ('recibido','pendiente_pago','confirmado','en_preparacion','en_horno','listo','en_camino','finalizado','cancelado')),
  estado_pago text not null check (estado_pago in ('pendiente','por_verificar','pagado','pagado_plataforma','reembolsado','sin_cobro')),
  estado_fiscal text not null default 'pendiente' check (estado_fiscal in ('pendiente','no_requerido','emitido','autorizado','rechazado','incidencia')),
  cierre text check (cierre in ('entregado_mostrador','servido','retirado','entregado_domicilio')),
  mesa text,
  referencia_retiro text,
  hora_pactada timestamptz,
  cliente_id uuid references clientes(id),
  nombre_cliente text,                            -- nombre visible para llamar el pedido (no datos sensibles)
  direccion_entrega text,
  referencia_entrega text,
  repartidor text,
  evidencia_entrega text,
  notas text not null default '',
  -- canal externo
  local_externo text,
  id_externo text,
  ingreso_manual boolean not null default false,
  mapeo_incompleto boolean not null default false,
  -- importes (centavos, IVA incluido)
  subtotal_centavos bigint not null default 0 check (subtotal_centavos >= 0),
  descuento_centavos bigint not null default 0 check (descuento_centavos >= 0),
  envio_centavos bigint not null default 0 check (envio_centavos >= 0),
  total_centavos bigint not null default 0 check (total_centavos >= 0),
  descuento_financiado_por text check (descuento_financiado_por in ('local','plataforma')),
  promocion_id uuid references promociones(id),
  -- tiempos
  creado_en timestamptz not null default now(),
  reserva_expira_en timestamptz,
  comanda_emitida_en timestamptz,
  eta_min int,
  eta_max int,
  horno_en timestamptz,
  listo_en timestamptz,
  despachado_en timestamptz,
  finalizado_en timestamptz,
  cancelado_en timestamptz,
  motivo_cancelacion text,
  -- seguimiento privado
  tracker_hash text unique,
  tracker_revocado_en timestamptz,
  version int not null default 1,
  creado_por uuid references usuarios(id),
  clave_idempotencia text unique,
  constraint externo_completo check ((canal in ('pedidosya','ubereats')) = (id_externo is not null)),
  constraint mesa_servir check (modalidad <> 'servir' or mesa is not null),
  constraint domicilio_direccion check (modalidad <> 'domicilio' or canal in ('pedidosya','ubereats') or direccion_entrega is not null),
  constraint cierre_modalidad check (cierre is null or
    (modalidad = 'para_llevar' and cierre = 'entregado_mostrador') or (modalidad = 'servir' and cierre = 'servido') or
    (modalidad = 'retirar' and cierre = 'retirado') or (modalidad = 'domicilio' and cierre = 'entregado_domicilio')),
  constraint finalizado_con_cierre check ((estado = 'finalizado') = (cierre is not null))
);
create unique index pedidos_externos_unicos on pedidos(canal, local_externo, id_externo) where id_externo is not null;
create index pedidos_estado on pedidos(estado, creado_en);
create index pedidos_creado on pedidos(creado_en desc);

create table pedido_items (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references pedidos(id) on delete cascade,
  producto_id uuid not null references productos(id),
  tamano_id uuid references tamanos(id),
  masa_id uuid references masas(id),
  cantidad int not null check (cantidad between 1 and 50),
  descripcion text not null,
  precio_unitario_centavos bigint not null check (precio_unitario_centavos >= 0),
  total_centavos bigint not null check (total_centavos >= 0),
  extras jsonb not null default '[]'::jsonb,     -- [{extra_id, codigo, nombre, precio_centavos}]
  notas text not null default '',
  codigo_externo text,
  formula jsonb not null default '[]'::jsonb,    -- consumo congelado: [{insumo_id, cantidad, receta_version_id}]
  costo_centavos numeric(18,6),                  -- costo congelado; null si falta algún costo
  iva_codigo text not null
);
create index pedido_items_pedido on pedido_items(pedido_id);

create table pedido_eventos (
  id bigserial primary key,
  pedido_id uuid not null references pedidos(id) on delete cascade,
  en timestamptz not null default now(),
  tipo text not null,
  de text,
  a text,
  usuario_id uuid references usuarios(id),
  actor text not null,
  detalle text not null default ''
);
create index pedido_eventos_pedido on pedido_eventos(pedido_id, en);

create table reservas (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references pedidos(id),
  insumo_id uuid not null references insumos(id),
  cantidad numeric(14,3) not null check (cantidad > 0),
  estado text not null default 'activa' check (estado in ('activa','consumida','liberada','vencida')),
  creada_en timestamptz not null default now(),
  expira_en timestamptz,
  unique (pedido_id, insumo_id)
);
create index reservas_activas on reservas(expira_en) where estado = 'activa';

-- ───────────────────────── Pagos ─────────────────────────
create table pagos (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references pedidos(id),
  metodo text not null check (metodo in ('efectivo','transferencia','tarjeta','plataforma')),
  monto_centavos bigint not null check (monto_centavos > 0),
  recibido_centavos bigint,                      -- efectivo entregado por el cliente
  estado text not null check (estado in ('pendiente_verificacion','confirmado','rechazado','revertido')),
  banco text,
  referencia_bancaria text,
  fecha_abono date,
  comprobante_cliente_recibido boolean not null default false,  -- una imagen NO confirma el pago
  verificado_por uuid references usuarios(id),
  verificado_en timestamptz,
  turno_id uuid references turnos_caja(id),
  motivo_rechazo text,
  creado_en timestamptz not null default now(),
  clave_idempotencia text unique,
  check (metodo <> 'transferencia' or estado <> 'confirmado' or (banco is not null and referencia_bancaria is not null and fecha_abono is not null))
);
-- Una referencia bancaria confirmada no se reutiliza.
create unique index pagos_referencia_unica on pagos(banco, upper(referencia_bancaria)) where metodo = 'transferencia' and estado = 'confirmado';
create index pagos_pedido on pagos(pedido_id);

-- ───────────────────────── Comandas e impresión ─────────────────────────
create table comandas (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null unique references pedidos(id),   -- una sola comanda lógica por pedido
  numero int not null,
  emitida_en timestamptz not null default now(),
  emitida_por uuid references usuarios(id),
  contenido jsonb not null
);

create table impresoras (
  id text primary key check (id in ('caja','cocina')),
  nombre text not null,
  adaptador text not null default 'simulado' check (adaptador in ('simulado','agente_local')),
  estado_simulado text not null default 'lista' check (estado_simulado in ('lista','sin_papel','desconectada','acuse_perdido')),
  ancho_columnas int not null default 42,
  actualizado_en timestamptz not null default now()
);

create table trabajos_impresion (
  id uuid primary key default gen_random_uuid(),
  impresora_id text not null references impresoras(id),
  tipo text not null check (tipo in ('comanda','ticket','precuenta','ride','cierre_caja')),
  pedido_id uuid references pedidos(id),
  comanda_id uuid references comandas(id),
  es_copia boolean not null default false,
  copia_numero int not null default 0,
  clave text not null unique,                    -- p. ej. comanda:<id>:original | comanda:<id>:copia:2
  contenido text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente','enviando','impreso','error','incierto','cancelado')),
  intentos int not null default 0,
  ultimo_error text,
  autorizado_por uuid references usuarios(id),
  motivo_copia text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  impreso_en timestamptz,
  check (impresora_id = 'cocina' or tipo <> 'comanda'),
  check (impresora_id = 'caja' or tipo = 'comanda'),
  check (not es_copia or (autorizado_por is not null and motivo_copia is not null))
);
create index trabajos_estado on trabajos_impresion(impresora_id, estado, creado_en);

-- ───────────────────────── Facturación electrónica ─────────────────────────
create table secuenciales (
  cod_doc text not null,
  estab text not null check (estab ~ '^\d{3}$'),
  pto_emi text not null check (pto_emi ~ '^\d{3}$'),
  ambiente text not null check (ambiente in ('1','2')),
  siguiente bigint not null check (siguiente between 1 and 999999999),
  primary key (cod_doc, estab, pto_emi, ambiente)
);

create table comprobantes (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid references pedidos(id),
  cod_doc text not null check (cod_doc in ('01','04')),
  estab text not null,
  pto_emi text not null,
  secuencial bigint not null,
  ambiente text not null,
  clave_acceso text not null unique check (clave_acceso ~ '^\d{49}$'),
  fecha_emision date not null,
  comprador jsonb not null,
  totales jsonb not null,
  importe_total_centavos bigint not null,
  estado text not null check (estado in ('firmado','enviado','recibido','en_proceso','devuelto','autorizado','no_autorizado','error_envio','anulado_nc')),
  xml_firmado text not null,
  numero_autorizacion text,
  fecha_autorizacion timestamptz,
  mensajes jsonb not null default '[]'::jsonb,
  intentos int not null default 0,
  simulado boolean not null,                     -- true = transporte/certificado de prueba: SIN VALIDEZ TRIBUTARIA
  certificado_prueba boolean not null,
  documento_modificado_id uuid references comprobantes(id),
  motivo text,
  creado_por uuid references usuarios(id),
  creado_en timestamptz not null default now(),
  unique (cod_doc, estab, pto_emi, secuencial, ambiente)
);
-- Una sola factura vigente por pedido.
create unique index una_factura_por_pedido on comprobantes(pedido_id) where cod_doc = '01' and estado not in ('devuelto','no_autorizado','anulado_nc');

-- ───────────────────────── Canales e integraciones ─────────────────────────
create table integraciones (
  canal text primary key check (canal in ('whatsapp','pedidosya','ubereats','sri','banco')),
  estado text not null default 'desactivada' check (estado in ('desactivada','simulador')),
  local_externo text,
  comision_pct numeric(5,2),                      -- null = sin contrato cargado (pendiente)
  notas text not null default '',
  actualizado_en timestamptz not null default now()
);

create table eventos_entrantes (
  id bigserial primary key,
  canal text not null,
  id_evento text not null,
  recibido_en timestamptz not null default now(),
  firma_valida boolean not null,
  simulado boolean not null,
  tipo text not null,
  payload jsonb not null,
  resultado text not null default 'pendiente',
  pedido_id uuid references pedidos(id),
  unique (canal, id_evento)
);

create table mapeos_externos (
  id uuid primary key default gen_random_uuid(),
  canal text not null check (canal in ('pedidosya','ubereats')),
  codigo_externo text not null,
  producto_id uuid references productos(id),
  tamano_id uuid references tamanos(id),
  extra_id uuid references extras(id),
  unique (canal, codigo_externo),
  check ((producto_id is null) <> (extra_id is null))
);

create table mensajes_whatsapp (
  id bigserial primary key,
  telefono text not null,
  direccion text not null check (direccion in ('entrante','saliente')),
  texto text not null,
  en timestamptz not null default now(),
  enviado_real boolean not null default false check (enviado_real = false),  -- sin envío real en esta fase
  pedido_id uuid references pedidos(id)
);
create index mensajes_whatsapp_tel on mensajes_whatsapp(telefono, en);

create table conversaciones_whatsapp (
  telefono text primary key,
  estado jsonb not null,
  derivada_a_humano boolean not null default false,
  motivo_derivacion text,
  actualizado_en timestamptz not null default now()
);

-- ───────────────────────── Finanzas ─────────────────────────
create table gastos (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  categoria text not null check (categoria in ('insumos','arriendo','servicios','sueldos','mantenimiento','marketing','comisiones','impuestos','otros')),
  descripcion text not null,
  monto_centavos bigint not null check (monto_centavos > 0),
  metodo text not null check (metodo in ('efectivo','transferencia','tarjeta')),
  proveedor_id uuid references proveedores(id),
  documento text,
  compra_id uuid references compras(id),
  turno_id uuid references turnos_caja(id),
  creado_por uuid not null references usuarios(id),
  creado_en timestamptz not null default now()
);

create table liquidaciones (
  id uuid primary key default gen_random_uuid(),
  canal text not null check (canal in ('pedidosya','ubereats')),
  periodo_desde date not null,
  periodo_hasta date not null,
  venta_bruta_centavos bigint not null,
  descuentos_plataforma_centavos bigint not null default 0,
  descuentos_local_centavos bigint not null default 0,
  comision_centavos bigint not null,
  retenciones_centavos bigint not null default 0,
  otros_cargos_centavos bigint not null default 0,
  neto_esperado_centavos bigint not null,
  neto_recibido_centavos bigint,
  recibido_en date,
  referencia_bancaria text,
  estado text not null default 'pendiente' check (estado in ('pendiente','recibida','con_diferencia')),
  notas text not null default '',
  creado_por uuid references usuarios(id),
  creado_en timestamptz not null default now(),
  check (periodo_hasta >= periodo_desde)
);
create table liquidacion_pedidos (
  liquidacion_id uuid not null references liquidaciones(id) on delete cascade,
  pedido_id uuid not null unique references pedidos(id),   -- un pedido se liquida una sola vez
  primary key (liquidacion_id, pedido_id)
);

create table movimientos_bancarios (
  id uuid primary key default gen_random_uuid(),
  banco text not null,
  fecha date not null,
  referencia text not null,
  descripcion text not null default '',
  monto_centavos bigint not null,
  conciliado_con text,                           -- pago:<id> | liquidacion:<id> | gasto:<id>
  conciliado_en timestamptz,
  importado_en timestamptz not null default now(),
  unique (banco, referencia, fecha, monto_centavos)
);
