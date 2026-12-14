# Backup seguro do banco PostgreSQL de producao (UniFAP Sorteios)
# Uso: pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/backup-db.ps1

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$backupDir = Join-Path $repoRoot "backups"
if (-not (Test-Path $backupDir)) {
  New-Item -ItemType Directory -Path $backupDir | Out-Null
}

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupFile = Join-Path $backupDir "unifap_sorteios_$timestamp.sql"

docker exec unifap_sorteios_db pg_dump -U postgres -d unifap_sorteios --clean --if-exists | Out-File -FilePath $backupFile -Encoding utf8

$info = Get-Item $backupFile
if (-not $info -or $info.Length -lt 512) {
  throw "Falha ao gerar backup valido em $backupFile"
}

# Manter apenas os 15 backups mais recentes
$oldBackups = Get-ChildItem -Path $backupDir -Filter "unifap_sorteios_*.sql" | Sort-Object LastWriteTime -Descending | Select-Object -Skip 15
foreach ($old in $oldBackups) {
  Remove-Item $old.FullName -Force
}

Write-Output "Backup salvo: $($info.FullName) ($($info.Length) bytes)"
