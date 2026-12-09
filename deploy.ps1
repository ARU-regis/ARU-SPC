param(
  [string]$Message = ""
)

$ErrorActionPreference = "Stop"
$DeploymentId = "AKfycbyYE-c5J4O_5pinqjmAgRVe19AfXWdPSx8cWyYO5L8bs94X8mmrw2-uxcFZFLXHmb1v"

if ([string]::IsNullOrWhiteSpace($Message)) {
  $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm"
  $Message = "Update ARU-SPC ($timestamp)"
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  ARU-SPC Dual Deploy (GitHub + GAS)" -ForegroundColor Cyan
Write-Host "  Message: $Message" -ForegroundColor Yellow
Write-Host "========================================" -ForegroundColor Cyan

# 1. Push to GitHub
Write-Host "`n[1/3] กำลังอัปเดตโค้ดขึ้น GitHub..." -ForegroundColor Green
if (-not (Test-Path ".git")) {
  git init -b main
}

git add -A
$changes = git status --porcelain
if ($changes) {
  git commit -m "$Message"
} else {
  Write-Host "ไม่มีไฟล์เปลี่ยนแปลงใหม่สำหรับ commit" -ForegroundColor DarkGray
}

$originUrl = git remote get-url origin 2>$null
if ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace($originUrl)) {
  $currentBranch = git rev-parse --abbrev-ref HEAD
  git push -u origin $currentBranch
  Write-Host "✅ อัปเดต GitHub ($originUrl) สำเร็จ" -ForegroundColor Green
} else {
  Write-Host "⚠️ ยังไม่ได้ผูก GitHub Remote (origin) — ข้ามขั้นตอน git push" -ForegroundColor Yellow
  Write-Host "   ผูกด้วยคำสั่ง: git remote add origin https://github.com/<username>/<repo>.git" -ForegroundColor Yellow
}

# 2. Push to Google Apps Script
Write-Host "`n[2/3] กำลังอัปโหลดไฟล์ขึ้น Google Apps Script (clasp push)..." -ForegroundColor Green
clasp.cmd push --force
if ($LASTEXITCODE -ne 0) {
  throw "clasp push ล้มเหลว กรุณาตรวจสอบการล็อกอิน (clasp.cmd login)"
}
Write-Host "✅ อัปโหลดขึ้น Google Apps Script สำเร็จ" -ForegroundColor Green

# 3. Update existing Web App Deployment
Write-Host "`n[3/3] กำลังอัปเดต Web App Deployment เวอร์ชันใหม่..." -ForegroundColor Green
clasp.cmd deploy -i $DeploymentId -d "$Message"
if ($LASTEXITCODE -ne 0) {
  throw "clasp deploy ล้มเหลว"
}

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "🎉 อัปเดตครบทั้ง GitHub และ Google Apps Script แล้ว!" -ForegroundColor Green
Write-Host "   หน้าผู้ประเมิน: https://script.google.com/macros/s/$DeploymentId/exec"
Write-Host "   หน้า Admin:   https://script.google.com/macros/s/$DeploymentId/exec?page=admin"
Write-Host "========================================" -ForegroundColor Cyan
