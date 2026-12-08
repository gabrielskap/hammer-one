# Backup lógico do schema hammer_pilot para servidores Windows. Agende no Agendador de Tarefas:
#   powershell -NoProfile -ExecutionPolicy Bypass -File C:\hammer-one\deploy\backup\backup.ps1
# Requer pg_dump e pg_restore no PATH. Use a conta de manutenção em HAMMER_BACKUP_URL (senha via pgpass.conf).
$ErrorActionPreference = 'Stop'

if (-not $env:HAMMER_BACKUP_URL) { throw 'Configure HAMMER_BACKUP_URL.' }
$dir = if ($env:HAMMER_BACKUP_DIR) { $env:HAMMER_BACKUP_DIR } else { 'C:\Backups\hammer-one' }
$keepDays = if ($env:HAMMER_BACKUP_KEEP_DAYS) { [int]$env:HAMMER_BACKUP_KEEP_DAYS } else { 30 }
$stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
$file = Join-Path $dir "hammer-one-$stamp.dump"

New-Item -ItemType Directory -Force -Path $dir | Out-Null
& pg_dump --format=custom --compress=9 --no-owner --schema=hammer_pilot --file="$file.partial" $env:HAMMER_BACKUP_URL
if ($LASTEXITCODE -ne 0) { throw 'pg_dump falhou.' }
& pg_restore --list "$file.partial" | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'O arquivo gerado não pôde ser lido pelo pg_restore.' }
Move-Item "$file.partial" $file
(Get-FileHash $file -Algorithm SHA256).Hash | Set-Content -Encoding ascii "$file.sha256"
Get-ChildItem $dir -Filter 'hammer-one-*.dump*' | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$keepDays) } | Remove-Item
Write-Output "$(Get-Date -Format o) backup concluído: $file"
