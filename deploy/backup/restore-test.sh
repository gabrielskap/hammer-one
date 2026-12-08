#!/usr/bin/env sh
# Teste de restauração: restaura o backup mais recente num banco DESCARTÁVEL e confere tabelas e migrações.
# Rode ao menos uma vez por mês e registre o resultado. Nunca aponte HAMMER_RESTORE_URL para homologação ou produção.
set -eu

: "${HAMMER_RESTORE_URL:?Configure HAMMER_RESTORE_URL com um banco descartável}"
DIR="${HAMMER_BACKUP_DIR:-/var/backups/hammer-one}"
FILE="${1:-$(ls -1t "$DIR"/hammer-one-*.dump | head -n 1)}"

sha256sum -c "$FILE.sha256"
psql "$HAMMER_RESTORE_URL" -v ON_ERROR_STOP=1 -c 'DROP SCHEMA IF EXISTS hammer_pilot CASCADE'
pg_restore --no-owner --exit-on-error --dbname="$HAMMER_RESTORE_URL" "$FILE"
psql "$HAMMER_RESTORE_URL" -v ON_ERROR_STOP=1 -At -c "
  SELECT 'migrações: ' || max(version) FROM hammer_pilot.migrations;
  SELECT 'usuários: ' || count(*) FROM hammer_pilot.users;
  SELECT 'eventos de auditoria: ' || count(*) FROM hammer_pilot.audit_events;"
echo "Restauração de $FILE conferida."
