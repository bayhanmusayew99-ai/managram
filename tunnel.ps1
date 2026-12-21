# ManaGram — awtomatiki tunnel (tunnelmole → serveo → cloudflared)
# Işletmek: tunnel.bat
# Her 20 sekuntda saglygy barlaýar; haýsy usul işlese, salgyny data\public-url.txt-a ýazýar.

$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

$port    = 5173
$log     = Join-Path $root 'data\tunnel.log'
$urlFile = Join-Path $root 'data\public-url.txt'
$key     = Join-Path $root 'data\serveo_key'
$sshExe  = "$env:WINDIR\System32\OpenSSH\ssh.exe"

function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  Write-Host $line
  Add-Content -Path $log -Value $line
}

function Test-Url($u) {
  try { $r = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 15 -MaximumRedirection 3; return ($r.StatusCode -eq 200) }
  catch { return $false }
}

function Save-Url($u) {
  if ((Get-Content $urlFile -Raw -ErrorAction SilentlyContinue).Trim() -ne $u) { Set-Content -Path $urlFile -Value $u }
  Write-Host ""
  Write-Host "  ==========================================" -ForegroundColor Cyan
  Write-Host "   SALGY: $u" -ForegroundColor Green
  Write-Host "  ==========================================" -ForegroundColor Cyan
  Write-Host "   Bu penjireni ýapmaň." -ForegroundColor Yellow
  Write-Host ""
}

function Kill-Tunnels {
  Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | ForEach-Object {
    $cl = $_.CommandLine
    if ($cl -and ($cl -match 'serveo\.net' -or $cl -match 'tunnelmole' -or $cl -match 'cloudflared')) {
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
  }
  Start-Sleep -Seconds 2
}

# ---------- 1) tunnelmole (häzir iň ygtybarly) ----------
function Try-Tunnelmole {
  Say "1) tunnelmole"
  Remove-Item 'data\tm.out', 'data\tm.err' -ErrorAction SilentlyContinue
  Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', "npx --yes tunnelmole $port > data\tm.out 2> data\tm.err" -WorkingDirectory $root -WindowStyle Hidden | Out-Null
  for ($i = 0; $i -lt 14; $i++) {
    Start-Sleep -Seconds 5
    $txt = Get-Content 'data\tm.out' -Raw -ErrorAction SilentlyContinue
    if ($txt -match '(https://[a-z0-9-]+\.tunnelmole\.net)') {
      $u = $Matches[1]
      if (Test-Url "$u/?h=1") { $script:tmUrl = $u; return $true }
    }
  }
  return $false
}

# ---------- 2) serveo (duran at) ----------
function Try-Serveo {
  $subs = @('managramx', 'managram88', 'managram24', 'managramchat', 'managramtm')
  $idxFile = Join-Path $root 'data\subidx.txt'
  $idx = 0
  if (Test-Path $idxFile) { $idx = [int]((Get-Content $idxFile -Raw).Trim()) }
  if ($idx -lt 0 -or $idx -ge $subs.Count) { $idx = 0 }
  $sub = $subs[$idx]
  $url = "https://$sub.serveousercontent.com"
  Say "2) serveo: $url"
  if (-not (Test-Path $key)) { return $false }
  Remove-Item 'data\serveo.err', 'data\serveo.out' -ErrorAction SilentlyContinue
  $proc = Start-Process -FilePath $sshExe -ArgumentList @(
    '-i', $key, '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=NUL',
    '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=20', '-o', 'ServerAliveCountMax=3',
    '-R', "$sub`:80:127.0.0.1:$port", 'serveo.net'
  ) -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput 'data\serveo.out' -RedirectStandardError 'data\serveo.err' -PassThru
  for ($i = 0; $i -lt 5; $i++) {
    Start-Sleep -Seconds 5
    if ($proc.HasExited) { break }
    if (Test-Url "$url/?h=1") { $script:serveoUrl = $url; return $true }
  }
  $err = Get-Content 'data\serveo.err' -Raw -ErrorAction SilentlyContinue
  if ($err) { Say ("  serveo: " + ($err.Trim() -split "`n")[0]) }
  Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
  Set-Content -Path $idxFile -Value (($idx + 1) % $subs.Count)
  return $false
}

# ---------- 3) cloudflared ----------
function Try-Cloudflared {
  Say "3) cloudflared"
  if (-not (Test-Path 'tools\cloudflared.exe')) { return $false }
  Remove-Item 'data\cf.log' -ErrorAction SilentlyContinue
  Start-Process -FilePath 'tools\cloudflared.exe' -ArgumentList 'tunnel', '--url', "http://127.0.0.1:$port", '--no-autoupdate', '--logfile', 'data\cf.log', '--loglevel', 'info' -WorkingDirectory $root -WindowStyle Hidden | Out-Null
  for ($i = 0; $i -lt 12; $i++) {
    Start-Sleep -Seconds 5
    $m = Select-String -Path 'data\cf.log' -Pattern '(https://[a-z0-9-]+\.trycloudflare\.com)' -AllMatches -ErrorAction SilentlyContinue |
         ForEach-Object { $_.Matches.Value } | Select-Object -Unique
    if ($m) { if (Test-Url "$($m[0])/?h=1") { $script:cfUrl = $m[0]; return $true } }
  }
  return $false
}

function Ensure-Server {
  $ok = $false
  try { $c = curl.exe -s -o NUL -w "%{http_code}" --max-time 5 "http://127.0.0.1:$port/"; if ($c -eq '200') { $ok = $true } } catch {}
  if (-not $ok) {
    Say "server ýok — başladýaryn"
    Start-Process node -ArgumentList 'server.js' -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput 'data\server.log' -RedirectStandardError 'data\server.err' | Out-Null
    Start-Sleep -Seconds 3
  }
}

function Supervise($u, $kind) {
  Say "$kind IŞLEÝÄR"
  Save-Url $u
  $bad = 0
  while ($true) {
    Start-Sleep -Seconds 20
    Ensure-Server
    if (Test-Url "$u/?h=2") { $bad = 0 }
    else { $bad++; Say "$kind jogap bermeýär ($bad/3)" }
    if ($bad -ge 3) { Say "$kind durnuksyz"; return }
  }
}

Say "=== ManaGram tuneli başlaýar ==="
Ensure-Server

while ($true) {
  Kill-Tunnels

  $script:tmUrl = $null
  if (Try-Tunnelmole) { Supervise $script:tmUrl 'tunnelmole'; continue }

  $script:serveoUrl = $null
  if (Try-Serveo) { Supervise $script:serveoUrl 'serveo'; continue }

  $script:cfUrl = $null
  if (Try-Cloudflared) { Supervise $script:cfUrl 'cloudflared'; continue }

  Say "Hiç bir usul işlemedi — 30 sekuntdan gaýtadan"
  Kill-Tunnels
  Start-Sleep -Seconds 30
}
