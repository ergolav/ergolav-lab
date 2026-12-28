# Το εβδομαδιαίο αντίγραφο της βάσης, στα Windows (docs/backup.md). Το ξεκινά κάθε μέρα ο Προγραμματιστής εργασιών· αν το τελευταίο αντίγραφο είναι
# νεότερο από μία εβδομάδα, δεν κάνει τίποτα. Έτσι, αν ο υπολογιστής ήταν κλειστός ή κάτι απέτυχε, ξαναδοκιμάζει την επόμενη μέρα.
# -Tora: αμέσως, όσο νέο κι αν είναι το τελευταίο. Δεν δείχνει και δεν γράφει πουθενά τη σύνδεση ή τον κωδικό. Windows PowerShell 5.1.
param([switch]$Tora)
$ErrorActionPreference = 'Stop'
$base = Split-Path -Parent $MyInvocation.MyCommand.Path
$log = Join-Path $base 'istoriko.txt'
$quiet = $env:ERGOLAV_BACKUP_QUIET -eq '1'      # τεστ: χωρίς παράθυρα

function Say([string]$text, [int]$seconds, [int]$icon){
  if($quiet){ return }
  try { [void](New-Object -ComObject WScript.Shell).Popup($text, $seconds, 'ergolav: αντίγραφο της βάσης', $icon + 4096) } catch { }
}
function Note([string]$text){
  $old = @(); if(Test-Path -LiteralPath $log){ $old = @(Get-Content -LiteralPath $log -Encoding UTF8 -Tail 300) }
  [IO.File]::WriteAllLines($log, [string[]]($old + "== $(Get-Date -Format 'yyyy-MM-dd HH:mm')" + ($text.TrimEnd() -split "`r?`n")), (New-Object Text.UTF8Encoding $true))
}
# Κλειδωμένα από τα Windows (DPAPI): ανοίγουν μόνο στον ίδιο υπολογιστή, με τον ίδιο χρήστη.
function Unlock([string]$name){
  $secure = (Get-Content -LiteralPath (Join-Path $base $name) -Raw).Trim() | ConvertTo-SecureString
  $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
}
function Newest($cfg){
  $found = @(Get-ChildItem -LiteralPath $cfg.out -File -ErrorAction SilentlyContinue | ForEach-Object { if($_.Name -match "^ergolav-$($cfg.ref)-(\d{8}T\d{6})Z\.sql\.gz\.enc$"){ $Matches[1] } } | Sort-Object)
  if(-not $found.Count){ return $null }
  [DateTime]::ParseExact($found[-1], "yyyyMMdd'T'HHmmss", [Globalization.CultureInfo]::InvariantCulture, 'AssumeUniversal, AdjustToUniversal')
}

$last = $null
try {
  $cfg = Get-Content -LiteralPath (Join-Path $base 'rythmiseis.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $last = Newest $cfg
  if(-not $Tora -and $last){ $age = ([DateTime]::UtcNow - $last).TotalDays; if($age -ge 0 -and $age -lt 6.5){ exit 0 } }
  $db = Unlock 'syndesi.txt'; $pass = Unlock 'kodikos.txt'
  $start = New-Object Diagnostics.ProcessStartInfo
  $start.FileName = $cfg.bash
  $start.Arguments = '"{0}" "{1}"' -f (Join-Path $base 'backup.sh').Replace('\', '/'), $cfg.out.Replace('\', '/')
  $start.UseShellExecute = $false; $start.CreateNoWindow = $true
  $start.RedirectStandardInput = $true; $start.RedirectStandardOutput = $true; $start.RedirectStandardError = $true
  $start.StandardOutputEncoding = [Text.Encoding]::UTF8; $start.StandardErrorEncoding = [Text.Encoding]::UTF8
  $vars = @{ERGOLAV_BACKUP_DB = $db; ERGOLAV_BACKUP_PASS = $pass; PGCONNECT_TIMEOUT = '30'; PGCLIENTENCODING = 'UTF8'; PATH = $cfg.pgbin + [IO.Path]::PathSeparator + $env:PATH}
  if($db -notmatch '@(localhost|127\.0\.0\.1)[:/]'){ $vars.PGSSLMODE = 'require' }
  foreach($k in $vars.Keys){ $start.EnvironmentVariables[$k] = $vars[$k] }
  $p = [Diagnostics.Process]::Start($start)
  $p.StandardInput.Close()
  $out = $p.StandardOutput.ReadToEndAsync(); $err = $p.StandardError.ReadToEndAsync()
  $p.WaitForExit()
  $text = ($out.Result + $err.Result).Replace($db, '***').Replace($pass, '***')
  $now = Newest $cfg
  $ok = $p.ExitCode -eq 0 -and $now -and ($null -eq $last -or $now -gt $last)
} catch { $ok = $false; $text = 'ΑΠΕΤΥΧΕ: ' + $_.Exception.Message }
Note $text
if($Tora){ Write-Host $text }
if($ok){ Say "Το αντίγραφο έγινε και ελέγχθηκε. Δεν χρειάζεται να κάνεις τίποτα." 15 64; exit 0 }
$when = if($last){ $last.ToLocalTime().ToString('dd/MM/yyyy') } else { 'κανένα' }
Say "Το αντίγραφο της βάσης ΔΕΝ έγινε.`nΤελευταίο καλό: $when.`n`nΔεν χάθηκε τίποτα. Θα ξαναδοκιμάσει μόνο του αύριο.`nΑν το δεις και αύριο, στείλε το αρχείο:`n$log" 3000 48
exit 1
