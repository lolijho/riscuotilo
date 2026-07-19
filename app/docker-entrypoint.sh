#!/bin/sh
set -e

echo "[avvio] applico le migrazioni database..."
node scripts/migrate.mjs

echo "[avvio] avvio Riscuotilo sulla porta ${PORT:-3000}"
exec node server.js
