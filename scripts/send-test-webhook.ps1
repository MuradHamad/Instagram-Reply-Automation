param(
    [string]$AppSecret = "",
    [string]$MediaId = "18079492703568856"
)

# Read from .dev.vars if no param passed
if (-not $AppSecret) {
    $devVars = Join-Path $PSScriptRoot "..\\.dev.vars"
    if (Test-Path $devVars) {
        Get-Content $devVars | ForEach-Object {
            if ($_ -match "^META_APP_SECRET=(.+)$") {
                $AppSecret = $matches[1].Trim()
            }
        }
    }
}

if (-not $AppSecret) {
    Write-Error "No APP_SECRET. Pass -AppSecret <value> or set META_APP_SECRET in .dev.vars"
    exit 1
}

$TARGET_URL = "https://instagram-reply-automation.murad-hamad-2004.workers.dev/webhook"

$payload = @{
    entry = @(
        @{
            changes = @(
                @{
                    field = "comments"
                    value = @{
                        id   = "test_comment_123"
                        text = "send me the link please"
                        from = @{
                            id       = "999999999"
                            username = "test_user"
                        }
                        media = @{
                            id = $MediaId
                        }
                    }
                }
            )
        }
    )
} | ConvertTo-Json -Depth 10 -Compress

# Compute HMAC-SHA256
$hmac = [System.Security.Cryptography.HMACSHA256]::new([System.Text.Encoding]::UTF8.GetBytes($AppSecret))
$hashBytes = $hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($payload))
$hmac.Dispose()
$signature = "sha256=" + (($hashBytes | ForEach-Object { $_.ToString("x2") }) -join "")

Write-Host "POST $TARGET_URL"
Write-Host "X-Hub-Signature-256: $signature"
Write-Host "Payload: $payload"
Write-Host ""

try {
    $response = Invoke-WebRequest `
        -Uri $TARGET_URL `
        -Method POST `
        -ContentType "application/json" `
        -Headers @{ "X-Hub-Signature-256" = $signature } `
        -Body $payload `
        -UseBasicParsing

    Write-Host "Status : $($response.StatusCode) $($response.StatusDescription)"
    Write-Host "Body   : $($response.Content)"
} catch {
    $code = $_.Exception.Response.StatusCode.value__
    $body = $_.ErrorDetails.Message
    Write-Host "Status : $code"
    Write-Host "Body   : $body"
}
