param([string]$Message = "Update: $(Get-Date -Format 'yyyy-MM-dd HH:mm')")

$ErrorActionPreference = "Stop"
$blockedPathPattern = '(^|/)\.env(?:\.[^/]+)?$|(^|/)(?:service-account[^/]*|[^/]*-service-account[^/]*|[^/]*firebase-adminsdk[^/]*|firebase-key[^/]*|[^/]*-firebase-key[^/]*)\.json$|(^|/)(?:keys|backup|firestore-export)(?:/|$)|(^|/)[^/]+\.(?:pem|p12|p8|key)$|(^|/)[^/]*backup[^/]*\.json$'

function Get-BlockedPaths([string[]]$Paths) {
  @($Paths | Where-Object {
    $_ -match $blockedPathPattern -and $_ -notmatch '(^|/)\.env\.example$'
  })
}

Write-Host "Deploy preflight..." -ForegroundColor Cyan

$trackedPaths = @(git ls-files)
if ($LASTEXITCODE -ne 0) {
  throw "Không thể đọc danh sách file Git. Hãy chạy script trong thư mục repository."
}

$stagedPaths = @(git diff --cached --name-only)
if ($LASTEXITCODE -ne 0) {
  throw "Không thể kiểm tra các file đã stage."
}

$blockedPaths = @(
  (Get-BlockedPaths $trackedPaths)
  (Get-BlockedPaths $stagedPaths)
) | Sort-Object -Unique

if ($blockedPaths.Count -gt 0) {
  Write-Error "Từ chối deploy vì có file nhạy cảm đã được theo dõi/stage: $($blockedPaths -join ', '). Hãy gỡ khỏi Git index và xoay khóa nếu từng push."
  exit 1
}

if (-not (git status --porcelain)) {
  Write-Host "Không có thay đổi" -ForegroundColor Yellow
  exit 0
}

git add -A
if ($LASTEXITCODE -ne 0) {
  throw "Git add thất bại."
}

$stagedPaths = @(git diff --cached --name-only)
if ($LASTEXITCODE -ne 0) {
  throw "Không thể xác minh nội dung đã stage."
}

$blockedPaths = @(Get-BlockedPaths $stagedPaths)
if ($blockedPaths.Count -gt 0) {
  Write-Error "Từ chối deploy vì phát hiện file nhạy cảm trong thay đổi stage: $($blockedPaths -join ', ')."
  exit 1
}

git commit -m $Message
if ($LASTEXITCODE -ne 0) {
  throw "Git commit thất bại."
}

git push origin main
if ($LASTEXITCODE -ne 0) {
  throw "Git push thất bại."
}

Write-Host "Đã push! Đợi 1-2 phút để Vercel deploy." -ForegroundColor Green
