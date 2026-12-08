// Dirección IP del cliente detrás de proxies declarados (AHP-003 §2: no confiar en cabeceras falsificables).
/** IP del cliente SOLO si hay proxies declarados (AHP_PROXIES_CONFIABLES = cuántos proxies propios añaden
 * X-Forwarded-For). Se toma la entrada que agregó el proxy más externo de confianza, contando desde la derecha;
 * lo que escribió el cliente a la izquierda se ignora. Sin proxy declarado → null (no se confía en cabeceras). */
export function ipDesdeCabeceras(xff: string | null, proxies = Number(process.env.AHP_PROXIES_CONFIABLES ?? 0)) {
  if (!Number.isInteger(proxies) || proxies < 1 || !xff) return null;
  const partes = xff.split(",").map((x) => x.trim()).filter(Boolean);
  const ip = partes[partes.length - proxies];
  return ip && /^[0-9a-f:.]{3,45}$/i.test(ip) ? ip : null;
}

