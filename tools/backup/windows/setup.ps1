# Εγκατάσταση του εβδομαδιαίου αντιγράφου στα Windows (docs/backup.md). Ανοίγει με διπλό κλικ στο EGKATASTASI.cmd. Δεν θέλει δικαιώματα διαχειριστή.
#  1. Βρίσκει το Git Bash και τα pg_dump/psql.  2. Ζητά σε παράθυρο τη σύνδεση και τον κωδικό των αντιγράφων.  3. Παίρνει ένα αντίγραφο ΤΩΡΑ.
#  4. Μόνο αν πετύχει, το βάζει να τρέχει μόνο του. Αν αποτύχει, δεν μένει κανένας κωδικός στον υπολογιστή.
# -Afairesi: σταματά το αυτόματο και σβήνει τους κωδικούς. Τα αντίγραφα μένουν.
param([string]$Folder = (Join-Path $env:USERPROFILE 'ergolav-backups'), [string]$PgBin = '', [switch]$Afairesi, [string]$Eikona = '')
$ErrorActionPreference = 'Stop'
$REF = 'myyecdraxrkkwojppglb'      # το prod. Δεν είναι μυστικό: φαίνεται και στη διεύθυνση της εφαρμογής προς τη βάση
$TASK = 'ergolav-antigrafo'
$SPOT = '\[YOUR-[A-Z-]*PASSWORD\]'      # η θέση του κωδικού στη διεύθυνση: η Supabase έγραφε [YOUR-PASSWORD], από 12/2026 [YOUR-DATABASE-PASSWORD]
$base = Join-Path $env:LOCALAPPDATA 'ergolav-backup'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$secrets = 'syndesi.txt', 'kodikos.txt'

function Stop-With([string]$text){ Write-Host ''; Write-Host "ΣΤΑΜΑΤΗΣΕ: $text" -ForegroundColor Yellow; exit 1 }
function Remove-Secrets { foreach($f in $secrets){ Remove-Item -LiteralPath (Join-Path $base $f) -Force -ErrorAction SilentlyContinue } }

if($Afairesi){
  if(Get-ScheduledTask -TaskName $TASK -ErrorAction SilentlyContinue){ Unregister-ScheduledTask -TaskName $TASK -Confirm:$false }
  Remove-Secrets
  Write-Host 'ΕΤΟΙΜΟ. Το αυτόματο αντίγραφο σταμάτησε και οι κωδικοί σβήστηκαν από αυτόν τον υπολογιστή. Τα αντίγραφα έμειναν.'
  exit 0
}

# ── Τι λείπει; ──
$git = Get-Command git.exe -ErrorAction SilentlyContinue | Select-Object -First 1
$bash = @("$env:ProgramFiles\Git\bin\bash.exe", "${env:ProgramFiles(x86)}\Git\bin\bash.exe", "$env:LOCALAPPDATA\Programs\Git\bin\bash.exe",
  $(if($git){ Join-Path (Split-Path -Parent (Split-Path -Parent $git.Source)) 'bin\bash.exe' })) | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1      # ποτέ το bash του WSL (System32)
if(-not $bash){ Stop-With "Λείπει το Git. Κατέβασέ το από https://git-scm.com/download/win , πάτα «Next» σε όλα, και άνοιξε ξανά αυτό το αρχείο." }
$pg = Get-Command pg_dump.exe -ErrorAction SilentlyContinue | Select-Object -First 1
$bins = @($PgBin) + @(Get-ChildItem "$env:ProgramFiles\PostgreSQL" -Directory -ErrorAction SilentlyContinue | Sort-Object { [double]($_.Name -replace '[^\d.]', '0') } -Descending | ForEach-Object { Join-Path $_.FullName 'bin' }) + @($(if($pg){ Split-Path -Parent $pg.Source }))
$pgbin = $bins | Where-Object { $_ -and (Test-Path -LiteralPath (Join-Path $_ 'pg_dump.exe')) -and (Test-Path -LiteralPath (Join-Path $_ 'psql.exe')) } | Select-Object -First 1
if(-not $pgbin){ Stop-With "Λείπει το εργαλείο της PostgreSQL. Κατέβασε την πιο νέα έκδοση από https://www.postgresql.org/download/windows/ . Στο «Select Components» άφησε τσεκαρισμένο ΜΟΝΟ το «Command Line Tools». Μετά άνοιξε ξανά αυτό το αρχείο." }

# ── Η σύνδεση: όπως την αντιγράφει από τη Supabase, και ο κωδικός χωριστά (τα ειδικά σύμβολα τα φτιάχνουμε εμείς) ──
function Get-Problem([string]$conn, [string]$db, [string]$pass, [string]$again){
  if($conn -notmatch '^postgres(ql)?://'){ return 'Η διεύθυνση πρέπει να αρχίζει από postgresql://' }
  if($conn -notmatch "^postgres(ql)?://postgres\.$REF[:@]"){ return 'Αυτή η διεύθυνση δεν είναι του ergolav (prod), ή δεν είναι «Session pooler».' }
  if($conn -match ':6543/'){ return 'Αυτή είναι η «Transaction pooler». Αντίγραψε τη «Session pooler».' }
  if($conn -match $SPOT -and -not $db){ return 'Λείπει ο κωδικός της βάσης.' }
  if($pass.Length -lt 12){ return 'Ο κωδικός των αντιγράφων έχει τουλάχιστον 12 χαρακτήρες.' }
  if($pass -cne $again){ return 'Ο κωδικός των αντιγράφων δεν είναι ίδιος και στα δύο.' }
  if($pass -ceq $db){ return 'Έβαλες τον ίδιο κωδικό στη βάση και στα αντίγραφα. Είναι δύο διαφορετικοί.' }
  ''
}
function Show-Form {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  [Windows.Forms.Application]::EnableVisualStyles()
  $f = New-Object Windows.Forms.Form -Property @{Text = 'ergolav: αυτόματο αντίγραφο της βάσης'; ClientSize = '560,470'; StartPosition = 'CenterScreen'; FormBorderStyle = 'FixedDialog'; MaximizeBox = $false; TopMost = $true; Font = (New-Object Drawing.Font 'Segoe UI', 11)}
  $y = 14; $boxes = @{}
  foreach($r in @(
      @('conn', '1. Διεύθυνση της βάσης', 'Supabase → ergolav → Connect → Session pooler. Όπως είναι, χωρίς να αλλάξεις κάτι.', $false),
      @('db', '2. Κωδικός της βάσης', 'Από το Bitwarden.', $true), @('pass', '3. Κωδικός των αντιγράφων', 'Από το Bitwarden, «ergolav / backups». Άλλος από τον προηγούμενο.', $true), @('again', '4. Ξανά ο κωδικός των αντιγράφων', '', $true))){
    $f.Controls.Add((New-Object Windows.Forms.Label -Property @{Text = $r[1]; Left = 20; Top = $y; Width = 520; Height = 24; Font = (New-Object Drawing.Font 'Segoe UI Semibold', 11)}))
    $boxes[$r[0]] = New-Object Windows.Forms.TextBox -Property @{Left = 20; Top = $y + 26; Width = 520; UseSystemPasswordChar = $r[3]; AccessibleName = $r[1]}
    $f.Controls.Add($boxes[$r[0]])
    if($r[2]){ $f.Controls.Add((New-Object Windows.Forms.Label -Property @{Text = $r[2]; Left = 20; Top = $y + 56; Width = 520; Height = 22; ForeColor = 'DimGray'; Font = (New-Object Drawing.Font 'Segoe UI', 9)})) }      # άδειο θα σκέπαζε το κόκκινο μήνυμα
    $y += $(if($r[2]){ 86 } else { 62 })
  }
  $bad = New-Object Windows.Forms.Label -Property @{Left = 20; Top = $y; Width = 520; Height = 48; ForeColor = 'Firebrick'}
  $go = New-Object Windows.Forms.Button -Property @{Text = 'Συνέχεια'; Left = 300; Top = $y + 50; Width = 240; Height = 46}
  $no = New-Object Windows.Forms.Button -Property @{Text = 'Άκυρο'; Left = 20; Top = $y + 50; Width = 150; Height = 46; DialogResult = 'Cancel'}
  $f.Controls.AddRange(@($bad, $go, $no)); $f.AcceptButton = $go; $f.CancelButton = $no; $f.ClientSize = New-Object Drawing.Size 560, ($y + 112)
  $go.Add_Click({ $bad.Text = Get-Problem $boxes.conn.Text.Trim() $boxes.db.Text $boxes.pass.Text $boxes.again.Text; if(-not $bad.Text){ $f.DialogResult = 'OK' } })
  if($Eikona){      # τεστ: φωτογραφίζει το παράθυρο και κλείνει
    $f.Add_Shown({ $boxes.conn.Text = "postgresql://postgres.${REF}:[YOUR-DATABASE-PASSWORD]@localhost:5432/postgres"; foreach($k in 'db', 'pass', 'again'){ $boxes[$k].Text = 'idios-kodikos-1' }; $go.PerformClick(); $f.Refresh(); $b = New-Object Drawing.Bitmap $f.Width, $f.Height; $f.DrawToBitmap($b, (New-Object Drawing.Rectangle 0, 0, $f.Width, $f.Height)); $b.Save($Eikona); $f.DialogResult = 'Cancel' })
  }
  $r = $f.ShowDialog(); $out = @($boxes.conn.Text.Trim(), $boxes.db.Text, $boxes.pass.Text); $f.Dispose()
  if($r -ne 'OK'){ return $null }
  $out
}
if($env:ERGOLAV_SETUP_CONN){      # τεστ: χωρίς παράθυρο
  $in = @($env:ERGOLAV_SETUP_CONN, $env:ERGOLAV_SETUP_DB, $env:ERGOLAV_SETUP_PASS)
  $bad = Get-Problem $in[0] $in[1] $in[2] $in[2]; if($bad){ Stop-With $bad }
} else { $in = Show-Form; if(-not $in){ Stop-With 'Πάτησες «Άκυρο». Δεν άλλαξε τίποτα.' } }
$conn = $in[0]; if($conn -match $SPOT){ $conn = $conn.Replace($Matches[0], [Uri]::EscapeDataString($in[1])) }; $pass = $in[2]

# ── Αρχεία: έξω από τον φάκελο του repo, ώστε καμία αλλαγή εκεί να μην πειράζει το αντίγραφο ──
New-Item -ItemType Directory -Force -Path $base, $Folder | Out-Null
foreach($f in "$here\..\backup.sh", "$here\..\prune.sh", "$here\check.sh"){
  [IO.File]::WriteAllText((Join-Path $base (Split-Path -Leaf $f)), [IO.File]::ReadAllText($f).Replace("`r`n", "`n"), (New-Object Text.UTF8Encoding $false))
}
Copy-Item -LiteralPath "$here\run.ps1" -Destination $base -Force
[IO.File]::WriteAllText((Join-Path $base 'rythmiseis.json'), (@{bash = $bash; pgbin = $pgbin; out = (Resolve-Path -LiteralPath $Folder).ProviderPath; ref = $REF} | ConvertTo-Json), (New-Object Text.UTF8Encoding $true))

# ── Ανοίγει ο κωδικός το παλιό αντίγραφο; Λάθος κωδικός τώρα = αντίγραφα που δεν ανοίγουν όταν χρειαστούν ──
$old = Get-ChildItem -LiteralPath $Folder -File | Where-Object { $_.Name -match "^ergolav-$REF-\d{8}T\d{6}Z\.sql\.gz\.enc$" } | Sort-Object Name | Select-Object -Last 1
if($old){
  $env:ERGOLAV_BACKUP_PASS = $pass
  & $bash (Join-Path $base 'check.sh').Replace('\', '/') $old.FullName.Replace('\', '/'); $opens = $LASTEXITCODE -eq 0
  Remove-Item Env:ERGOLAV_BACKUP_PASS
  if(-not $opens){ Stop-With "Ο κωδικός των αντιγράφων δεν ανοίγει το προηγούμενο αντίγραφο ($($old.Name)). Βρες τον σωστό στο Bitwarden και ξεκίνα πάλι. Δεν άλλαξε τίποτα." }
  Write-Host "Βρέθηκε το προηγούμενο αντίγραφο ($($old.Name)) και ο κωδικός το ανοίγει."
} else { Write-Host "Στον φάκελο $Folder δεν υπάρχει προηγούμενο αντίγραφο." }

# ── Ένα αντίγραφο τώρα ──
ConvertTo-SecureString $conn -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath (Join-Path $base $secrets[0]) -Encoding ASCII
ConvertTo-SecureString $pass -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath (Join-Path $base $secrets[1]) -Encoding ASCII
Write-Host 'Παίρνω ένα αντίγραφο τώρα. Μην κλείσεις το παράθυρο…'
$done = $false
try {
  $was = $env:ERGOLAV_BACKUP_QUIET; $env:ERGOLAV_BACKUP_QUIET = '1'
  & "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File (Join-Path $base 'run.ps1') -Tora
  $first = $LASTEXITCODE; $env:ERGOLAV_BACKUP_QUIET = $was
  if($first -ne 0){ Stop-With 'Το αντίγραφο δεν έγινε. Οι κωδικοί σβήστηκαν από τον υπολογιστή. Στείλε μια φωτογραφία από αυτό το παράθυρο.' }
  $act = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "{0}"' -f (Join-Path $base 'run.ps1'))
  $set = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RunOnlyIfNetworkAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 1)
  Register-ScheduledTask -TaskName $TASK -Action $act -Trigger (New-ScheduledTaskTrigger -Daily -At '11:00') -Settings $set -Description 'Εβδομαδιαίο κρυπτογραφημένο αντίγραφο της βάσης του ergolav (tools/backup/windows)' -Force | Out-Null
  $done = $true
} finally { if(-not $done){ Remove-Secrets } }
Write-Host ''
Write-Host "ΕΤΟΙΜΟ. Από εδώ και πέρα γίνεται μόνο του, μία φορά την εβδομάδα. Αντίγραφα: $Folder" -ForegroundColor Green
