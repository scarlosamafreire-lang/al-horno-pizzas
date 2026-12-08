-- AHP-003 §4: conservación histórica de comprobantes.
-- 1) Datos del emisor y del régimen CONGELADOS al emitir (el RIDE histórico no cambia si cambia la configuración).
alter table comprobantes add column emisor jsonb;
-- 2) Un comprobante simulado nunca figura como autorizado por el SRI.
alter table comprobantes drop constraint comprobantes_estado_check;
update comprobantes set estado = 'autorizado_simulado' where estado = 'autorizado' and (simulado or certificado_prueba);
alter table comprobantes add constraint comprobantes_estado_check check (estado in
  ('firmado','enviado','recibido','en_proceso','devuelto','autorizado','autorizado_simulado','no_autorizado','error_envio','anulado_nc'));
alter table comprobantes add constraint simulado_no_autorizado check (not (estado = 'autorizado' and (simulado or certificado_prueba)));
alter table pedidos drop constraint pedidos_estado_fiscal_check;
update pedidos p set estado_fiscal = 'simulado' where estado_fiscal = 'autorizado'
  and exists (select 1 from comprobantes c where c.pedido_id = p.id and c.cod_doc = '01' and c.estado = 'autorizado_simulado');
alter table pedidos add constraint pedidos_estado_fiscal_check check (estado_fiscal in
  ('pendiente','no_requerido','emitido','autorizado','simulado','rechazado','incidencia'));
-- 3) Los campos tributarios de un comprobante no se modifican ni se borran después de firmado.
create function comprobante_inmutable() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'Los comprobantes electrónicos no se borran (%).', old.clave_acceso; end if;
  if new.xml_firmado is distinct from old.xml_firmado or new.clave_acceso is distinct from old.clave_acceso or new.secuencial is distinct from old.secuencial
     or new.estab is distinct from old.estab or new.pto_emi is distinct from old.pto_emi or new.ambiente is distinct from old.ambiente or new.cod_doc is distinct from old.cod_doc
     or new.fecha_emision is distinct from old.fecha_emision or new.comprador is distinct from old.comprador or new.totales is distinct from old.totales
     or new.importe_total_centavos is distinct from old.importe_total_centavos or new.simulado is distinct from old.simulado or new.certificado_prueba is distinct from old.certificado_prueba
     or (old.emisor is not null and new.emisor is distinct from old.emisor) then
    raise exception 'Los datos tributarios de un comprobante firmado son inmutables (%).', old.clave_acceso;
  end if;
  return new;
end $$;
create trigger comprobantes_inmutables before update or delete on comprobantes for each row execute function comprobante_inmutable();
