#requires -Version 5.1
# All-social autopost orchestrator.
# Picks a poster + music track, refreshes out/props.json, renders the 15s
# SocialPost composition to out/social.mp4, then attempts an Instagram post
# (skipped if .env / .ig_token.json are missing). LinkedIn caption posting is
# handled separately by the self-hosted n8n cron.

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$LogDir = Join-Path $Root 'logs'
if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir | Out-Null }
$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$LogFile = Join-Path $LogDir "autopost_$Stamp.log"
Start-Transcript -Path $LogFile -Append | Out-Null

function Step($msg) { Write-Host "[$(Get-Date -Format HH:mm:ss)] $msg" }

try {
    $PublicDir = Join-Path $Root 'public'
    $PropsPath = Join-Path $Root 'out\props.json'
    $videoPath = Join-Path $Root 'out\social.mp4'

    # Prefer the fresh video Claude routine just rendered; fall back to local render.
    $videoFresh = $false
    if (Test-Path $videoPath) {
        $ageMin = ((Get-Date) - (Get-Item $videoPath).LastWriteTime).TotalMinutes
        if ($ageMin -lt 60) {
            $sizeMB = [math]::Round((Get-Item $videoPath).Length / 1MB, 1)
            Step ("using Claude routine video ({0:N1} MB, {1:N1} min old) - skipping render" -f $sizeMB, $ageMin)
            $videoFresh = $true
        } else {
            Step ("existing video is stale ({0:N1} min old) - falling back to local render" -f $ageMin)
        }
    } else {
        Step 'no existing video - falling back to local render'
    }

    if (-not $videoFresh) {
        Step 'rotating fallback assets'
        $props = Get-Content $PropsPath -Raw | ConvertFrom-Json

        $posters = Get-ChildItem $PublicDir -File |
            Where-Object { $_.Name -like 'social_poster_*' -and $_.Extension -in '.png','.jpg' } |
            Sort-Object LastWriteTime -Descending
        if (-not $posters) { throw 'no posters found in public/' }
        $candidates = $posters | Where-Object { $_.Name -ne $props.imagePath }
        if (-not $candidates) { $candidates = $posters }
        $newPoster = $candidates | Get-Random
        $props.imagePath = $newPoster.Name
        Step "fallback poster: $($newPoster.Name)"

        $tracks = Get-ChildItem $PublicDir -File -Filter 'pixabay_*.mp3'
        if ($tracks) {
            $newTrack = $tracks | Where-Object { $_.Name -ne $props.musicPath } | Get-Random
            if (-not $newTrack) { $newTrack = $tracks | Get-Random }
            $props.musicPath = $newTrack.Name
            Step "fallback music: $($newTrack.Name)"
        }

        $json = $props | ConvertTo-Json -Depth 10
        [System.IO.File]::WriteAllText($PropsPath, $json, [System.Text.UTF8Encoding]::new($false))

        Step 'rendering Remotion fallback (this takes ~30-90s)'
        & node scripts/render.js
        if ($LASTEXITCODE -ne 0) { throw "remotion render failed (exit $LASTEXITCODE)" }
        $sizeMB = [math]::Round((Get-Item $videoPath).Length / 1MB, 1)
        Step "rendered out/social.mp4 ($sizeMB MB)"
    }

    function Invoke-WithRetry($label, [scriptblock]$block) {
        $ok = $false
        for ($i = 1; $i -le 2; $i++) {
            # Run native command with stdout piped to Out-Host (keeps lines out of the
            # function's return value so the caller's if() doesn't see truthy stdout strings).
            # Do NOT use 2>&1 in PS 5.1 with ErrorActionPreference=Stop — NativeCommandError
            # wraps stderr as a terminating error and kills the whole script.
            $prev = $ErrorActionPreference
            $ErrorActionPreference = 'Continue'
            try { & $block | Out-Host } catch { Write-Warning "$label threw: $_" }
            $ErrorActionPreference = $prev
            if ($LASTEXITCODE -eq 0) { $ok = $true; break }
            if ($i -lt 2) {
                Write-Warning "$label attempt $i failed (exit $LASTEXITCODE) - retrying after 15s"
                Start-Sleep -Seconds 15
            }
        }
        if (-not $ok) { Write-Warning "$label failed after 2 attempts (exit $LASTEXITCODE)" }
        $global:LASTEXITCODE = 0
        return $ok
    }

    $envFile = Join-Path $Root '.env'
    $igTokenFile = Join-Path $Root '.ig_token.json'
    if ((Test-Path $envFile) -and (Test-Path $igTokenFile)) {
        Step 'posting to Instagram'
        if (Invoke-WithRetry 'instagram post' { & node scripts/post_instagram.js --video out/social.mp4 --caption '@out/ig_caption.txt' }) {
            Step 'instagram post OK'
        }
    } else {
        Write-Warning 'skipping Instagram: .env or .ig_token.json missing'
    }

    $liTokenFile = Join-Path $Root '.li_token.json'
    if (Test-Path $liTokenFile) {
        Step 'posting to LinkedIn'
        if (Invoke-WithRetry 'linkedin post' { & node scripts/post_linkedin.js --video out/social.mp4 --caption '@out/ig_caption.txt' }) {
            Step 'linkedin post OK'
        }
    } else {
        Write-Warning 'skipping LinkedIn: .li_token.json missing (generate at developers.linkedin.com/tools/oauth/token-generator)'
    }

    Step 'done'
}
catch {
    Write-Error $_
    exit 1
}
finally {
    Stop-Transcript | Out-Null
}
