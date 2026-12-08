-- AHP-003 §2: sesiones de dispositivos compartidos.
-- ultima_actividad: solo la actualizan acciones del usuario (no la consulta automática de pantallas), para que el
-- vencimiento por inactividad funcione también en pantallas que se refrescan solas.
-- reautenticado_en: confirmación reciente de contraseña exigida para acciones sensibles.
alter table sesiones add column ultima_actividad timestamptz not null default now();
alter table sesiones add column reautenticado_en timestamptz;
alter table sesiones add column motivo_cierre text check (motivo_cierre in ('salida','bloqueo','inactividad','revocacion','cambio_usuario'));
create index sesiones_activas on sesiones(usuario_id) where revocada_en is null;
