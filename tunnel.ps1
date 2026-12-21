# ManaGram — awtomatiki tunnel (serveo hemişelik at → tunnelmole → cloudflared)
# Işletmek: tunnel.bat
# Her 30 sekuntda usullary nobat bilen synaýar; haýsy işlese, salgyny data\public-url.txt-a ýazýar.

$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

$port      = 5173
# Duran at: indiki atlar nobat bilen synalýar (biri "tutulan" bolsa, beýlekä geçýär)
$subs      = @('managramtm', 'managramchat', 'managram24', 'managram88', 'managramx')
$idxFile   = Join-Path $root 'data\subidx.txt'
$idx       = 0
if (Test-Path $idxFile) { $idx = [int]((Get-Content $idxFile -Raw).Trim()) }
if ($idx -lt 0 -or $idx -ge $subs.Count) { $idx = 0 }
$sub       = $subs[$idx]
$serveoUrl = "https://$sub.serveousercontent.com"
$key       = Join-Path $root 'data\serveo_key'
$log       = Join-Path $root 'data\tunnel.log'
$urlFile   = Join-Path $root 'data\public-url.txt'
$sshExe    = "$env:WINDIR\System32\OpenSSH\ssh.exe"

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
  if ((Get-Content $urlFile -Raw -ErrorAction SilentlyContinue).Trim() -ne $u) {
    Set-Content -Path $urlFile -Value $u
  }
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
}

# ---------- usullar ----------
function Try-Serveo {
  Say "1) serveo: $serveoUrl"
  for ($k = 1; $k -le 3; $k++) {
    Remove-Item 'data\serveo.err', 'data\serveo.out' -ErrorAction SilentlyContinue
    Start-Process -FilePath $sshExe -ArgumentList @(
      '-i', $key, '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=NUL',
      '-o', 'ServerAliveInterval=20', '-o', 'ServerAliveCountMax=3',
      '-R', "$sub`:80:127.0.0.1:$port", 'serveo.net'
    ) -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput 'data\serveo.out' -RedirectStandardError 'data\serveo.err' | Out-Null
    Start-Sleep -Seconds 9
    $err = Get-Content 'data\serveo.err' -Raw -ErrorAction SilentlyContinue
    if ($err -match 'remote port forwarding failed') {
      Say "  '$sub' aty başga sessiýa bilen tutulan — indiki ata geçýäris"
      Get-Process ssh -ErrorAction SilentlyContinue | Stop-Process -Force
      Start-Sleep -Seconds 3
      return $false
    }
    for ($i = 0; $i -lt 5; $i++) {
      if (Test-Url $serveoUrl) { return $true }
      Start-Sleep -Seconds 6
    }
  }
  return $false
}

function Try-Tunnelmole {
  Say "2) tunnelmole"
  Remove-Item 'data\tm.out', 'data\tm.err' -ErrorAction SilentlyContinue
  Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', "npx --yes tunnelmole $port >> data\tm.out 2>> data\tm.err" -WorkingDirectory $root -WindowStyle Hidden | Out-Null
  for ($i = 0; $i -lt 18; $i++) {
    Start-Sleep -Seconds 5
    $txt = Get-Content 'data\tm.out' -Raw -ErrorAction SilentlyContinue
    if ($txt -match '(https://[a-z0-9-]+\.tunnelmole\.net)') {
      if (Test-Url $Matches[1]) { $script:tmUrl = $Matches[1]; return $true }
    }
  }
  return $false
}

function Try-Cloudflared {
  Say "3) cloudflared"
  if (-not (Test-Path 'tools\cloudflared.exe')) { return $false }
  Remove-Item 'data\cf.log' -ErrorAction SilentlyContinue
  Start-Process -FilePath 'tools\cloudflared.exe' -ArgumentList 'tunnel', '--url', "http://127.0.0.1:$port", '--no-autoupdate', '--logfile', 'data\cf.log', '--loglevel', 'info' -WorkingDirectory $root -WindowStyle Hidden | Out-Null
  for ($i = 0; $i -lt 12; $i++) {
    Start-Sleep -Seconds 5
    $m = Select-String -Path 'data\cf.log' -Pattern '(https://[a-z0-9-]+\.trycloudflare\.com)' -AllMatches -ErrorAction SilentlyContinue |
         ForEach-Object { $_.Matches.Value } | Select-Object -Unique
    if ($m) { $script:cfUrl = $m[0]; return (Test-Url $m[0]) }
  }
  return $false
}

function Supervise($u, $kind) {
  Say "$kind IŞLEÝÄR"
  Save-Url $u
  $bad = 0
  while ($true) {
    Start-Sleep -Seconds 20
    if (Test-Url $u) { $bad = 0 }
    else { $bad++; Say "$kind jogap bermeýär ($bad/3)" }
    if ($bad -ge 3) { Say "$kind durnuksyz"; return }
  }
}

# ---------- başlangyç ----------
if (-not (Test-Path $key)) {
  Say "Açar döredilýär"
  & ssh-keygen -t ed25519 -f $key -N '""' -C 'managram' | Out-Null
}

Say "=== ManaGram tuneli başlaýar (awtomatiki usul saýlamak) ==="

$serveoFails = 0
while ($true) {
  if (-not (Test-Path 'data\data.json')) { }

  $ok = $false
  Kill-Tunnels; Start-Sleep -Seconds 2

  if (Try-Serveo) { Supervise $serveoUrl 'serveo'; continue }

  # at tutulan/başarmady — indiki ata geçip gaýtadan synanyşýarys
  $serveoFails++
  $idx = ($idx + 1) % $subs.Count
  Set-Content -Path $idxFile -Value $idx
  $sub = $subs[$idx]
  $serveoUrl = "https://$sub.serveousercontent.com"
  if ($serveoFails -lt $subs.Count) {
    Say "  indiki at: $serveoUrl"
    Start-Sleep -Seconds 3
    continue
  }
  Say "serveo atlarynyň hemmesi başarmady — ätiýaçlyk usullara geçýäris"
  $serveoFails = 0

  Kill-Tunnels; Start-Sleep -Seconds 2
  $script:tmUrl = $null
  if (Try-Tunnelmole) { Supervise $script:tmUrl 'tunnelmole'; continue }

  Kill-Tunnels; Start-Sleep -Seconds 2
  $script:cfUrl = $null
  if (Try-Cloudflared) { Supervise $script:cfUrl 'cloudflared'; continue }

  Say "Hiç bir usul işlemedi — 60 sekuntdan gaýtadan"
  Kill-Tunnels
  Start-Sleep -Seconds 60
}
