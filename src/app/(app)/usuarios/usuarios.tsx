"use client";
import { useState } from "react";
import { api, useDatos } from "@/lib/cliente";
import { ROL, fechaHora } from "@/lib/etiquetas";
import { Boton, Campo, Cargando, Dialogo, Encabezado, ErrorCarga, Insignia, Panel } from "@/components/ui";

type U = { id: string; email: string; nombre: string; rol: string; activo: boolean; debe_cambiar_clave: boolean; delegado_recetas: boolean; bloqueado_hasta: string | null; ultimo_acceso: string | null };
const DESCRIPCION: Record<string, string> = {
  propietaria: "Todo, incluidas recetas, usuarios, facturación y configuración.", administracion: "Operación y negocio; recetas solo si es delegado autorizado.",
  caja: "Vender, cobrar, verificar transferencias, facturar y despachar.", cocina: "Comandas, mermas y consulta de recetas.", despacho: "Entregas y cierre de pedidos.", consulta: "Solo lectura de indicadores y registros.",
};

export function Usuarios() {
  const { datos, error, recargar } = useDatos<{ usuarios: U[] }>("/api/usuarios");
  const [nuevo, setNuevo] = useState(false);
  const [clave, setClave] = useState<U | null>(null);
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  const act = async (u: U, cambios: Record<string, unknown>) => { await api("/api/usuarios", { accion: "actualizar", id: u.id, ...cambios }); await recargar(); };
  return (
    <div>
      <Encabezado titulo="Usuarios" descripcion="Cada persona con su cuenta y el rol mínimo para su trabajo. Cambiar el rol o desactivar cierra sus sesiones." acciones={<Boton variante="primario" onClick={() => setNuevo(true)}>Crear usuario</Boton>} />
      <Panel sinRelleno><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla">
        <thead><tr><th>Persona</th><th>Rol</th><th>Recetas</th><th>Estado</th><th>Último acceso</th><th></th></tr></thead>
        <tbody>{datos.usuarios.map((u) => (
          <tr key={u.id}>
            <td><span className="font-semibold">{u.nombre}</span><span className="block text-[13px] text-oregano">{u.email}</span></td>
            <td><label className="sr-only" htmlFor={`rol-${u.id}`}>Rol de {u.nombre}</label>
              <select id={`rol-${u.id}`} className="entrada min-h-9 py-1 w-44" value={u.rol} onChange={(e) => void act(u, { rol: e.target.value })}>{Object.entries(ROL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
              <span className="block text-[12px] text-oregano max-w-56 mt-1">{DESCRIPCION[u.rol]}</span></td>
            <td>{u.rol === "administracion" ? <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" className="size-5" checked={u.delegado_recetas} onChange={(e) => void act(u, { delegado_recetas: e.target.checked })} />Delegado</label> : u.rol === "propietaria" ? "Sí" : "—"}</td>
            <td>{u.activo ? <Insignia tono="albahaca">Activo</Insignia> : <Insignia>Inactivo</Insignia>}{u.debe_cambiar_clave && <Insignia tono="ambar" className="ml-1">Clave temporal</Insignia>}{u.bloqueado_hasta && new Date(u.bloqueado_hasta) > new Date() && <Insignia tono="pomodoro" className="ml-1">Bloqueado</Insignia>}</td>
            <td className="num text-[13px]">{u.ultimo_acceso ? fechaHora(u.ultimo_acceso) : "Nunca"}</td>
            <td><div className="flex gap-1.5 justify-end"><Boton variante="fantasma" onClick={() => setClave(u)}>Clave temporal</Boton><Boton variante={u.activo ? "peligro" : "secundario"} onClick={() => act(u, { activo: !u.activo })}>{u.activo ? "Desactivar" : "Activar"}</Boton></div></td>
          </tr>))}</tbody></table></div></Panel>
      {nuevo && <FormaUsuario alCerrar={() => setNuevo(false)} alListo={async () => { setNuevo(false); await recargar(); }} />}
      {clave && <FormaClave u={clave} alCerrar={() => setClave(null)} />}
    </div>
  );
}

function FormaUsuario({ alCerrar, alListo }: { alCerrar: () => void; alListo: () => Promise<void> }) {
  const [d, setD] = useState({ nombre: "", email: "", rol: "caja", clave_temporal: "" });
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Crear usuario">
      <div className="flex flex-col gap-3">
        <Campo etiqueta="Nombre">{(id) => <input id={id} className="entrada" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} />}</Campo>
        <Campo etiqueta="Correo">{(id) => <input id={id} type="email" className="entrada" value={d.email} onChange={(e) => setD({ ...d, email: e.target.value })} />}</Campo>
        <Campo etiqueta="Rol" ayuda={DESCRIPCION[d.rol]}>{(id) => <select id={id} className="entrada" value={d.rol} onChange={(e) => setD({ ...d, rol: e.target.value })}>{Object.entries(ROL).filter(([k]) => k !== "propietaria").map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Campo>
        <Campo etiqueta="Contraseña temporal" ayuda="Mínimo 12 caracteres con letras y números. Deberá cambiarla al ingresar.">{(id) => <input id={id} type="password" autoComplete="new-password" className="entrada" value={d.clave_temporal} onChange={(e) => setD({ ...d, clave_temporal: e.target.value })} />}</Campo>
      </div>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton><Boton variante="primario" exito="Usuario creado." onClick={async () => { await api("/api/usuarios", { accion: "crear", ...d }); await alListo(); }}>Crear usuario</Boton></div>
    </Dialogo>
  );
}

function FormaClave({ u, alCerrar }: { u: U; alCerrar: () => void }) {
  const [c, setC] = useState("");
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo={`Clave temporal para ${u.nombre}`}>
      <Campo etiqueta="Nueva contraseña temporal" ayuda="Cierra sus sesiones abiertas y le pedirá cambiarla al ingresar.">{(id) => <input id={id} type="password" autoComplete="new-password" className="entrada" value={c} onChange={(e) => setC(e.target.value)} />}</Campo>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton><Boton variante="primario" exito="Contraseña temporal asignada." onClick={async () => { await api("/api/usuarios", { accion: "restablecer", id: u.id, clave_temporal: c }); alCerrar(); }}>Asignar</Boton></div>
    </Dialogo>
  );
}
