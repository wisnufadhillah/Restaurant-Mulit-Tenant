param(
  [string]$TargetTestDb = "restaurant_restore_test"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$EnvFile = Join-Path $RepoRoot "apps\api\.env"
if (-not (Test-Path $EnvFile)) {
  Write-Error "apps/api/.env tidak ditemukan."
  exit 1
}

$DbLine = Get-Content $EnvFile | Where-Object { $_ -match "^DATABASE_URL=" } | Select-Object -First 1
if (-not $DbLine) {
  Write-Error "DATABASE_URL tidak ditemukan di apps/api/.env."
  exit 1
}

$RawUrl = ($DbLine -replace "^DATABASE_URL=", "").Trim().Trim('"').Trim("'")
$Uri = [System.Uri]$RawUrl
$UserInfo = $Uri.UserInfo.Split(":", 2)
$DbUser = [System.Uri]::UnescapeDataString($UserInfo[0])
$DbPass = if ($UserInfo.Length -gt 1) { [System.Uri]::UnescapeDataString($UserInfo[1]) } else { "" }
$DbHost = $Uri.Host
$DbPort = if ($Uri.Port -gt 0) { $Uri.Port } else { 5432 }
$DbName = $Uri.AbsolutePath.TrimStart("/")

if ($TargetTestDb -notmatch '^[a-z_][a-z0-9_]{0,62}$' -or $TargetTestDb -in @("postgres", "template0", "template1") -or $TargetTestDb -eq $DbName) {
  Write-Error "TargetTestDb harus nama database uji yang aman dan berbeda dari database sumber."
  exit 1
}

$env:PGPASSWORD = $DbPass
$TargetCreated = $false
try {
  $Ready = & pg_isready -h $DbHost -p $DbPort -U $DbUser 2>&1
  if ($LASTEXITCODE -ne 0) {
    Write-Error "PostgreSQL target ($DbHost`:$DbPort) tidak merespons. Pastikan container/service database aktif."
    exit 1
  }

  Write-Host "[0/5] Menjalankan migrasi terbaru pada database sumber ..."
  & npm --prefix (Join-Path $RepoRoot "apps\api") run db:migrate
  if ($LASTEXITCODE -ne 0) { throw "Migrasi database sumber gagal." }

  $Timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
  $BackupDir = Join-Path $RepoRoot ".local\backups"
  New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
  $DumpFile = Join-Path $BackupDir "restaurant_$Timestamp.dump"
  $MenuImgDir = Join-Path $RepoRoot ".local\menu-images"
  $MenuArchive = Join-Path $BackupDir "menu-images_$Timestamp.zip"

  $Sw = [System.Diagnostics.Stopwatch]::StartNew()
  Write-Host "[1/5] Menjalankan pg_dump ke $DumpFile ..."
  & pg_dump -h $DbHost -p $DbPort -U $DbUser -Fc -f $DumpFile $DbName
  if ($LASTEXITCODE -ne 0) { throw "pg_dump gagal." }

  if (Test-Path $MenuImgDir) {
    Write-Host "[2/5] Mengarsipkan foto menu ke $MenuArchive ..."
    Compress-Archive -Path (Join-Path $MenuImgDir "*") -DestinationPath $MenuArchive -Force -ErrorAction SilentlyContinue
  } else {
    Write-Host "[2/5] Direktori .local/menu-images belum ada, arsip dilewati."
  }

  $ExistingTarget = & psql -h $DbHost -p $DbPort -U $DbUser -d postgres -At -v ON_ERROR_STOP=1 -c "SELECT 1 FROM pg_database WHERE datname = '$TargetTestDb';"
  if ($LASTEXITCODE -ne 0) { throw "Gagal memeriksa database target." }
  if ($ExistingTarget) { throw "Database target '$TargetTestDb' sudah ada; gunakan nama unik baru." }

  Write-Host "[3/5] Membuat database uji sementara '$TargetTestDb' ..."
  & psql -h $DbHost -p $DbPort -U $DbUser -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $TargetTestDb;" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Pembuatan database target gagal." }
  $TargetCreated = $true

  Write-Host "[4/5] Menjalankan pg_restore ke '$TargetTestDb' ..."
  & pg_restore -h $DbHost -p $DbPort -U $DbUser -d $TargetTestDb --no-owner --no-privileges $DumpFile
  if ($LASTEXITCODE -ne 0) { throw "pg_restore gagal." }

  Write-Host "[5/5] Verifikasi tabel, jumlah baris, dan exclusion constraint ..."
  $VerifySql = @"
SELECT count(*) AS table_count FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
SELECT conname FROM pg_constraint WHERE contype = 'x';
SELECT 'tenants' AS tbl, count(*) FROM tenants
UNION ALL SELECT 'outlets', count(*) FROM outlets
UNION ALL SELECT 'staff', count(*) FROM staff
UNION ALL SELECT 'menu_items', count(*) FROM menu_items
UNION ALL SELECT 'dining_tables', count(*) FROM dining_tables
UNION ALL SELECT 'weekly_hours', count(*) FROM weekly_hours
UNION ALL SELECT 'reservations', count(*) FROM reservations
UNION ALL SELECT 'orders', count(*) FROM orders
UNION ALL SELECT 'order_payment_events', count(*) FROM order_payment_events
UNION ALL SELECT 'chat_sessions', count(*) FROM chat_sessions
UNION ALL SELECT 'knowledge_documents', count(*) FROM knowledge_documents
UNION ALL SELECT 'menu_uploads', count(*) FROM menu_uploads;
SELECT 'foreign_keys' AS kind, count(*) FROM pg_constraint WHERE contype = 'f'
UNION ALL SELECT 'composite_foreign_keys', count(*) FROM pg_constraint WHERE contype = 'f' AND cardinality(conkey) > 1
UNION ALL SELECT 'indexes', count(*) FROM pg_indexes WHERE schemaname = 'public'
UNION ALL SELECT 'enums', count(*) FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typtype = 'e';
SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name DESC LIMIT 1;
SELECT count(*) AS applied_migrations FROM _prisma_migrations WHERE finished_at IS NOT NULL;
SELECT count(*) AS joined_reservation_table_sample FROM reservations r JOIN dining_tables d ON d.tenant_id = r.tenant_id AND d.outlet_id = r.outlet_id AND d.id = r.table_id WHERE r.status = 'confirmed';
"@
  & psql -h $DbHost -p $DbPort -U $DbUser -d $TargetTestDb -v ON_ERROR_STOP=1 -c $VerifySql
  if ($LASTEXITCODE -ne 0) { throw "Verifikasi pasca-restore gagal." }

  $OverlapSql = @"
DO `$body$
DECLARE r reservations%ROWTYPE;
BEGIN
  SELECT * INTO r FROM reservations WHERE status = 'confirmed' LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tidak ada reservasi confirmed untuk tes overlap.'; END IF;
  BEGIN
    INSERT INTO reservations (id, tenant_id, outlet_id, table_id, reference_code, management_token_hash, management_expires_at, guest_name, guest_phone, start_at, end_at, party_size, status, source, idempotency_key, request_hash)
    VALUES (gen_random_uuid(), r.tenant_id, r.outlet_id, r.table_id, 'rehearsal-' || gen_random_uuid()::text, repeat('0', 64), r.end_at + interval '1 hour', 'rehearsal', '0000000000', r.start_at, r.end_at, r.party_size, 'confirmed', 'web', gen_random_uuid()::text, repeat('0', 64));
    RAISE EXCEPTION 'Exclusion constraint tidak menolak overlap.';
  EXCEPTION WHEN exclusion_violation THEN RAISE NOTICE 'Overlap ditolak oleh exclusion constraint.';
  END;
END `$body$;
"@
  & psql -h $DbHost -p $DbPort -U $DbUser -d $TargetTestDb -v ON_ERROR_STOP=1 -c $OverlapSql
  if ($LASTEXITCODE -ne 0) { throw "Negative test overlap gagal." }

  $Sw.Stop()
  Write-Host "Rehearsal backup & restore selesai dalam $([math]::Round($Sw.Elapsed.TotalSeconds, 2)) detik."
} finally {
  if ($TargetCreated) { & psql -h $DbHost -p $DbPort -U $DbUser -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE $TargetTestDb;" 2>$null | Out-Null }
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
