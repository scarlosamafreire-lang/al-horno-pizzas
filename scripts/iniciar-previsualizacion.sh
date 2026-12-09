#!/usr/bin/env bash
# Comando de inicio de la PREVISUALIZACIÓN PRIVADA en Render (render.yaml). AHP-003.1.
# 1) prepara la base (compuerta, rol de aplicación, migraciones no destructivas, semilla solo si está vacía);
# 2) reemplaza este shell por `next start` con la URL del rol de aplicación, sin la credencial del dueño.
set -euo pipefail
url="$(npx tsx scripts/arrancar-previsualizacion.ts | tail -n 1)"
case "$url" in postgres://*|postgresql://*) ;; *) echo "[previsualización] la preparación no devolvió una URL de base válida" >&2; exit 1 ;; esac
export DATABASE_URL="$url"
unset DATABASE_URL_MIGRACION AHP_CLAVE_ROL_APP url
exec node node_modules/next/dist/bin/next start -p "${PORT:-10000}"
