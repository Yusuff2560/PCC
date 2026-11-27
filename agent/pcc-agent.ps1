#requires -Version 5.1
<#
.SYNOPSIS
  PC Kontrol Merkezi için salt-okunur Windows heartbeat ajanı.

.DESCRIPTION
  Açık fiziksel ağ bağdaştırıcılarının Get-NetAdapterStatistics ReceivedBytes
  sayaçlarını okur ve yapılandırılan aralıkla PCC API'sine JSON heartbeat gönderir.
  Gönderilen byte okunmaz veya gönderilmez.

  Bu script:
  - Ekran, klavye, fare veya oyun kontrolü yapmaz.
  - Komut almaz, servis kurmaz, PC kapatmaz.
  - Token'ı yalnızca PCC_AGENT_TOKEN ortam değişkeninden okur.
  - Token'ı ekrana veya günlüğe yazmaz.

  ÖNEMLİ: Bu script bu geliştirme ortamında Windows üzerinde çalıştırılmadı.
  Gerçek ağ kartı davranışı ve PowerShell sürümü sahada doğrulanmalıdır.

.EXAMPLE
  $env:PCC_API_URL = 'http://127.0.0.1:8787'
  $env:PCC_AGENT_TOKEN = 'pcc_agent_...'
  powershell -ExecutionPolicy Bypass -File .\pcc-agent.ps1

.EXAMPLE
  $env:PCC_API_URL = 'https://pcc-yonetim.example:8787'
  $env:PCC_AGENT_TOKEN = 'pcc_agent_...'
  powershell -ExecutionPolicy Bypass -File .\pcc-agent.ps1 -IntervalSeconds 120
#>
[CmdletBinding()]
param(
    [string]$ApiBaseUrl = $env:PCC_API_URL,

    [ValidateRange(10, 3600)]
    [int]$IntervalSeconds = 60
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$token = $env:PCC_AGENT_TOKEN
if ([string]::IsNullOrWhiteSpace($token)) {
    throw 'PCC_AGENT_TOKEN ortam değişkeni tanımlı değil. Ajan token’ını ortam değişkenine koyun.'
}

if ([string]::IsNullOrWhiteSpace($ApiBaseUrl)) {
    throw 'PCC_API_URL tanımlı değil. -ApiBaseUrl parametresi veya PCC_API_URL ortam değişkeni gerekli.'
}

function Test-PccLoopbackHost {
    param([string]$HostName)
    $normalized = $HostName.Trim().Trim('[', ']').ToLowerInvariant()
    if ($normalized -eq 'localhost' -or $normalized -eq '::1' -or $normalized -eq '0:0:0:0:0:0:0:1') {
        return $true
    }

    $address = $null
    if ([System.Net.IPAddress]::TryParse($normalized, [ref]$address)) {
        if ($address.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork) {
            $bytes = $address.GetAddressBytes()
            return ($bytes[0] -eq 127)
        }
    }
    return $false
}

function Assert-PccApiUrl {
    param([string]$Url)

    $parsed = $null
    if (-not [System.Uri]::TryCreate($Url, [System.UriKind]::Absolute, [ref]$parsed)) {
        throw 'PCC_API_URL geçerli bir mutlak URL olmalı.'
    }
    if ($parsed.Scheme -ne 'https' -and $parsed.Scheme -ne 'http') {
        throw 'PCC_API_URL yalnızca http:// veya https:// olabilir.'
    }
    if (-not [string]::IsNullOrEmpty($parsed.UserInfo)) {
        throw 'PCC_API_URL kullanıcı adı veya şifre içermemeli.'
    }
    if (-not [string]::IsNullOrEmpty($parsed.Query) -or -not [string]::IsNullOrEmpty($parsed.Fragment) -or $Url.Contains('?') -or $Url.Contains('#')) {
        throw 'PCC_API_URL query veya fragment içermemeli.'
    }
    if ($parsed.Scheme -eq 'http' -and -not (Test-PccLoopbackHost $parsed.Host)) {
        throw 'PCC_API_URL uzak hedef için HTTPS olmalı. HTTP yalnızca localhost, 127/8 veya ::1 üzerinde geliştirme içindir.'
    }

    return $parsed
}

$ApiBaseUrl = $ApiBaseUrl.Trim()
$null = Assert-PccApiUrl $ApiBaseUrl
$ApiBaseUrl = $ApiBaseUrl.TrimEnd('/')

$hostname = $env:COMPUTERNAME
if ([string]::IsNullOrWhiteSpace($hostname)) {
    $hostname = [System.Net.Dns]::GetHostName()
}
if ([string]::IsNullOrWhiteSpace($hostname)) {
    throw 'Windows bilgisayar adı okunamadı.'
}

# Windows PowerShell 5.1 için TLS 1.2; sertifika doğrulaması asla kapatılmaz.
# Invoke-RestMethod varsayılan sertifika doğrulamasını kullanır; doğrulamayı
# devre dışı bırakan bir parametre veya özel callback bu scriptte yoktur.
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
}
catch {
    # Daha yeni PowerShell sürümlerinde gerekli değildir.
}

$headers = @{
    Authorization = "Bearer $token"
    'User-Agent'  = 'pcc-agent/0.1'
}

Write-Host "PCC ajanı başladı. Hedef: $ApiBaseUrl · Hostname: $hostname · Aralık: $IntervalSeconds sn"
Write-Host 'Yalnızca salt-okunur ağ kartı sayaçları gönderilir. Ekran/klavye/fare/oyun kontrolü ve komut alma yoktur.'

function Get-PccAdapterStats {
    $adapters = @(Get-NetAdapter -Physical -ErrorAction Stop | Where-Object { $_.Status -eq 'Up' })
    if ($adapters.Count -eq 0) {
        throw 'Açık fiziksel ağ bağdaştırıcısı bulunamadı. Heartbeat gönderilmedi.'
    }

    $items = @()
    foreach ($adapter in $adapters) {
        $statistics = Get-NetAdapterStatistics -Name $adapter.Name -ErrorAction Stop
        $items += [pscustomobject]@{
            name          = [string]$adapter.Name
            receivedBytes = [long]$statistics.ReceivedBytes
        }
    }

    return $items
}

while ($true) {
    $stamp = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    try {
        $adapters = @(Get-PccAdapterStats)
        $receivedTotal = [long]0
        foreach ($adapter in $adapters) {
            $receivedTotal += $adapter.receivedBytes
        }

        $payload = [ordered]@{
            hostname = $hostname
            adapters = $adapters
        }

        $json = $payload | ConvertTo-Json -Depth 5 -Compress
        $body = [System.Text.Encoding]::UTF8.GetBytes($json)

        $response = Invoke-RestMethod `
            -Method Post `
            -Uri "$ApiBaseUrl/api/agent/heartbeat" `
            -Headers $headers `
            -Body $body `
            -ContentType 'application/json; charset=utf-8' `
            -TimeoutSec 20

        Write-Host "[$stamp] Heartbeat kabul edildi. Gün: $($response.day) · Adaptör: $($adapters.Count) · Alınan toplam: $receivedTotal bayt"
    }
    catch {
        Write-Warning "[$stamp] Heartbeat gönderilemedi: $($_.Exception.Message)"
    }

    Start-Sleep -Seconds $IntervalSeconds
}
