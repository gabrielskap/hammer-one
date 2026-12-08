#!/usr/bin/env sh
# Backup lógico do schema hammer_pilot com retenção. Agende no cron, por exemplo diariamente às 02:30:
#   30 2 * * * HAMMER_BACKUP_URL=... /opt/hammer-one/deploy/backup/backup.sh >> /var/log/hammer-backup.log 2>&1
# HAMMER_BACKUP_URL usa a conta de manutenção (leitura de todo o schema). A senha pode vir de ~/.pgpass.
set -eu

: "${HAMMER_BACKUP_URL:?Configure HAMMER_BACKUP_URL}"
DIR="${HAMMER_BACKUP_DIR:-/var/backups/hammer-one}"
KEEP_DAYS="${HAMMER_BACKUP_KEEP_DAYS:-30}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$DIR/hammer-one-$STAMP.dump"

mkdir -p "$DIR"
umask 077
pg_dump --format=custom --compress=9 --no-owner --schema=hammer_pilot --file="$FILE.partial" "$HAMMER_BACKUP_URL"
# Confere que o arquivo é legível antes de aceitá-lo.
pg_restore --list "$FILE.partial" > /dev/null
mv "$FILE.partial" "$FILE"
sha256sum "$FILE" > "$FILE.sha256"
find "$DIR" -name 'hammer-one-*.dump*' -type f -mtime +"$KEEP_DAYS" -delete
echo "$(date -u +%FT%TZ) backup concluído: $FILE"
