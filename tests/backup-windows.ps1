# Το εβδομαδιαίο αντίγραφο στα Windows, από την εγκατάσταση ως την αφαίρεση. Τρέχει στο GitHub (.github/workflows/backup-windows.yml), σε Windows
# PowerShell 5.1, με δική του προσωρινή PostgreSQL. Πλασματικά στοιχεία μόνο.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$REF = 'myyecdraxrkkwojppglb'; $DBPW = 'p@ss/w:rd#1 %'; $PASS = '/kodikos dokimis 12'; $TASK = 'ergolav-antigrafo'
$tmp = Join-Path $env:RUNNER_TEMP 'Άγγελος δοκιμή'; $out = Join-Path $tmp 'αντίγραφα'; $base = Join-Path $env:LOCALAPPDATA 'ergolav-backup'
$setup = Join-Path $PSScriptRoot '..\tools\backup\windows\setup.ps1'; $run = Join-Path $base 'run.ps1'
New-Item -ItemType Directory -Force $tmp, $out | Out-Null
function Check($ok, [string]$what){ if(-not $ok){ throw "FAIL: $what" }; Write-Host "ok  $what" }
function Name([double]$days){ "ergolav-$REF-$([DateTime]::UtcNow.AddDays(-$days).ToString('yyyyMMddTHHmmss'))Z.sql.gz.enc" }
function Files { @(Get-ChildItem -LiteralPath $out -File | Where-Object { $_.Name -like '*.enc' } | ForEach-Object Name | Sort-Object) }
function Run-Setup([hashtable]$in = @{}, [string[]]$more = @()){
  $env:ERGOLAV_SETUP_CONN = $(if($in.conn){ $in.conn } else { "postgresql://postgres.${REF}:[YOUR-DATABASE-PASSWORD]@localhost:5432/postgres" }); $env:ERGOLAV_SETUP_DB = $(if($in.db){ $in.db } else { $DBPW }); $env:ERGOLAV_SETUP_PASS = $(if($in.pass){ $in.pass } else { $PASS })
  $script:said = (powershell -NoProfile -ExecutionPolicy Bypass -File $setup -Folder $out @more | Out-String); $script:code = $LASTEXITCODE; Write-Host $said
}
$secret = { Test-Path (Join-Path $base 'syndesi.txt') }; $planned = { [bool](Get-ScheduledTask -TaskName $TASK -ErrorAction SilentlyContinue) }

# Προσωρινή βάση, με χρήστη όπως ο Session pooler της Supabase.
$pg = (Get-ChildItem "$env:ProgramFiles\PostgreSQL" -Directory | Select-Object -Last 1).FullName + '\bin'; $data = Join-Path $env:RUNNER_TEMP 'pgdata'; $pw = Join-Path $env:RUNNER_TEMP 'pw.txt'
[IO.File]::WriteAllText($pw, $DBPW); Get-Service postgresql* | Stop-Service -Force -ErrorAction SilentlyContinue
& "$pg\initdb.exe" -D $data -U "postgres.$REF" -A scram-sha-256 --pwfile=$pw -E UTF8 --locale=C | Out-Null; Check ($LASTEXITCODE -eq 0) 'προσωρινή βάση'
Start-Process "$pg\pg_ctl.exe" -ArgumentList "-D `"$data`" -l `"$env:RUNNER_TEMP\pg.log`" -o `"-p 5432`" start" -WindowStyle Hidden      # χωρίς -Wait: θα περίμενε και την ίδια τη βάση
for($i = 0; $i -lt 30; $i++){ & "$pg\pg_isready.exe" -h localhost -q; if($LASTEXITCODE -eq 0){ break }; Start-Sleep 1 }
$env:PGPASSWORD = $DBPW; $sql = Join-Path $env:RUNNER_TEMP 'stub.sql'
[IO.File]::WriteAllText($sql, "create schema auth; create schema storage; create table auth.users (id int); create table auth.identities (id int); create table storage.buckets (id int); create table storage.objects (id int); create table public.profiles (id int, name text); insert into auth.users values (1), (2); insert into public.profiles values (1, 'Δοκιμή Δοκιμάκη');")
& "$pg\psql.exe" -h localhost -U "postgres.$REF" -d postgres -X -q -v ON_ERROR_STOP=1 -f $sql; Check ($LASTEXITCODE -eq 0) 'πίνακες'; Remove-Item Env:PGPASSWORD

# Λάθη στην εγκατάσταση: τίποτα δεν μένει.
Run-Setup @{conn = 'postgresql://postgres.xykffuqjeruljtwpbrdf:[YOUR-PASSWORD]@localhost:5432/postgres'}; Check ($code -eq 1 -and $said -match 'prod') 'άλλο project: σταματά'
Run-Setup @{conn = "postgresql://postgres.${REF}:[YOUR-PASSWORD]@localhost:6543/postgres"}; Check ($code -eq 1 -and $said -match 'Transaction') 'Transaction pooler: σταματά'
Run-Setup @{db = 'lathos-kodikos'}; Check ($code -eq 1 -and $said -match 'ΑΠΕΤΥΧΕ' -and -not (& $secret) -and -not (& $planned) -and @(Files).Count -eq 0) 'λάθος κωδικός βάσης: ούτε κωδικοί, ούτε εργασία, ούτε αρχείο'
Check ($said -notmatch 'lathos-kodikos|kodikos dokimis') 'κανένας κωδικός στην οθόνη'

# Κανονική εγκατάσταση.
Run-Setup; Check ($code -eq 0 -and $said -match 'ΕΤΟΙΜΟ' -and @(Files).Count -eq 1 -and (& $planned)) 'εγκατάσταση με πρώτο αντίγραφο'
$kept = (Get-ChildItem $base -File | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join "`n"; Check ($kept -notmatch [regex]::Escape($PASS) -and $kept -notmatch 'p@ss|p%40ss') 'κανένας κωδικός γραμμένος ανοιχτά'
Check (-not (Get-ChildItem -LiteralPath $out -Filter '*.part*')) 'κανένα μισό αρχείο'
Check ((Get-Content -LiteralPath (Join-Path $out (@(Files)[0] + '.counts')) -Raw) -match '(?m)^auth\.users 2\s*$') 'γραμμές ανά πίνακα'
$env:PASS = $PASS; $env:MSYS2_ENV_CONV_EXCL = 'PASS'; $env:F = (Join-Path $out @(Files)[0]).Replace('\', '/'); $sh = Join-Path $env:RUNNER_TEMP 'open.sh'
[IO.File]::WriteAllText($sh, "openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:PASS < `"`$F`" | gunzip`n"); $plain = (& "$env:ProgramFiles\Git\bin\bash.exe" $sh.Replace('\', '/') | Out-String); Remove-Item Env:PASS
Check ($plain -match 'Δοκιμή Δοκιμάκη' -and $plain -match 'database dump complete') 'το αντίγραφο ανοίγει και έχει τα ελληνικά σωστά'

# Ξανά, με λάθος κωδικό αντιγράφων: το καταλαβαίνει από το προηγούμενο.
Run-Setup @{pass = 'allos-kodikos-123'}; Check ($code -eq 1 -and $said -match 'δεν ανοίγει' -and (& $secret) -and @(Files).Count -eq 1) 'λάθος κωδικός αντιγράφων: σταματά, και το αυτόματο μένει όπως ήταν'

# Η κάθε μέρα: νέο αντίγραφο μόνο αν πέρασε εβδομάδα.
powershell -NoProfile -ExecutionPolicy Bypass -File $run; Check ($LASTEXITCODE -eq 0 -and @(Files).Count -eq 1) 'πρόσφατο αντίγραφο: δεν κάνει τίποτα'
$now = @(Files)[0]; $week = Name 7; $old = Name 24; $keep = Name 14; Copy-Item -LiteralPath (Join-Path $out $now) (Join-Path $out $old); Copy-Item -LiteralPath (Join-Path $out $now) (Join-Path $out $keep); Rename-Item -LiteralPath (Join-Path $out $now) $week
Start-ScheduledTask -TaskName $TASK; for($i = 0; $i -lt 40 -and (Files) -contains $old; $i++){ Start-Sleep 2 }
$f = @(Files); Check ($f.Count -eq 3 -and $f -contains $week -and $f -contains $keep -and $f -notcontains $old) 'η εργασία των Windows: νέο αντίγραφο, και έσβησε μόνο το παλιό των 24 ημερών'
for($i = 0; $i -lt 20 -and (Get-ScheduledTask -TaskName $TASK).State -eq 'Running'; $i++){ Start-Sleep 2 }
Check ((Get-ScheduledTaskInfo -TaskName $TASK).LastTaskResult -eq 0) 'τελείωσε χωρίς σφάλμα'
$t = Get-ScheduledTask -TaskName $TASK; Check ($t.Settings.StartWhenAvailable -and -not $t.Settings.DisallowStartIfOnBatteries -and $t.Principal.RunLevel -eq 'Limited') 'τρέχει και αν ήταν κλειστός ο υπολογιστής, με μπαταρία, χωρίς δικαιώματα διαχειριστή'

# Η βάση δεν απαντά: τίποτα δεν σβήνεται, και το λέει.
& "$pg\pg_ctl.exe" -D $data -m fast -w stop | Out-Null; $before = @(Files); $env:ERGOLAV_BACKUP_QUIET = '1'
$said = (powershell -NoProfile -ExecutionPolicy Bypass -File $run -Tora | Out-String); Check ($LASTEXITCODE -eq 1 -and $said -match 'ΑΠΕΤΥΧΕ' -and -not (Compare-Object $before (Files))) 'χωρίς βάση: αποτυγχάνει και τα παλιά μένουν'
$log = Get-Content -LiteralPath (Join-Path $base 'istoriko.txt') -Raw -Encoding UTF8; Check ($log -match 'ΑΠΕΤΥΧΕ' -and $log -match 'Σβήστηκαν' -and $log -notmatch 'p%40ss|p@ss|kodikos dokimis') 'ιστορικό, χωρίς κωδικούς'

# Το παράθυρο, και η αφαίρεση με το .cmd.
Remove-Item Env:ERGOLAV_SETUP_CONN, Env:ERGOLAV_SETUP_DB, Env:ERGOLAV_SETUP_PASS
$said = (powershell -NoProfile -ExecutionPolicy Bypass -File $setup -Folder $out -Eikona (Join-Path $env:RUNNER_TEMP 'parathyro.png') | Out-String); Write-Host $said; Check ((Test-Path (Join-Path $env:RUNNER_TEMP 'parathyro.png')) -and $said -match 'Άκυρο') 'παράθυρο'
cmd /c "`"$(Join-Path $PSScriptRoot '..\tools\backup\windows\AFAIRESI.cmd')`" < nul"; Check (-not (& $secret) -and -not (& $planned) -and -not (Compare-Object $before (Files))) 'αφαίρεση: ούτε κωδικοί ούτε εργασία, τα αντίγραφα μένουν'
Write-Host 'WINDOWS BACKUP OK'
