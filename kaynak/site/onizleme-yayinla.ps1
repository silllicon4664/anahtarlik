# Önizleme yayını: site/web'i /anahtarlik/yeni/ tabanıyla derler, silllicon4664/anahtarlik deposunda YALNIZ yeni/ klasörünü
# değiştirir, kök index.html'in (kartın QR'ının açtığı kurulum sayfası) değişmediğini denetler, commit + push.
#   powershell -ExecutionPolicy Bypass -File site\onizleme-yayinla.ps1 -Mesaj "kısa açıklama"
# Kullanıcı onayı olmadan çalıştırma (herkese açık depoya yazar).
param([Parameter(Mandatory = $true)][string]$Mesaj)
$ErrorActionPreference = 'Stop'
$web = Join-Path $PSScriptRoot 'web'
$gecici = Join-Path $env:TEMP 'kipir-onizleme'
$cikti = Join-Path $gecici 'yeni'
$depo = Join-Path $gecici 'depo'
if (Test-Path $gecici) { Remove-Item -Recurse -Force $gecici }
New-Item -ItemType Directory -Force $gecici | Out-Null

Push-Location $web
try {
  $env:TABAN = '/anahtarlik/yeni/'; $env:SITE = 'https://silllicon4664.github.io'; $env:PUBLIC_ONIZLEME = '1'
  npx astro build --outDir $cikti
  if ($LASTEXITCODE -ne 0) { throw 'derleme basarisiz' }
} finally {
  Remove-Item Env:TABAN, Env:SITE, Env:PUBLIC_ONIZLEME -ErrorAction SilentlyContinue
  Pop-Location
}
if (Select-String -Path (Join-Path $cikti '*.html'), (Join-Path $cikti '**\*.html') -Pattern 'Program Files' -List -ErrorAction SilentlyContinue) { throw 'yol cevrilme hatasi: Program Files izi var' }

gh repo clone silllicon4664/anahtarlik $depo -- --depth 1
Push-Location $depo
try {
  $kokOnce = (Get-FileHash index.html).Hash
  if (Test-Path yeni) { git rm -r -q yeni }
  Copy-Item -Recurse $cikti (Join-Path $depo 'yeni')
  git add yeni
  if ((Get-FileHash index.html).Hash -ne $kokOnce) { throw 'kok index.html degisti, durduruldu' }
  $degisen = git diff --cached --name-only | Where-Object { $_ -notlike 'yeni/*' }
  if ($degisen) { throw "yeni/ disinda degisiklik var: $degisen" }
  git commit -q -m "Onizleme: $Mesaj" -m "Kok sayfa (QR kurulum) degismedi." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  git push origin HEAD
  git log --oneline -1
} finally { Pop-Location }
"Yayinda: https://silllicon4664.github.io/anahtarlik/yeni/ (GitHub Pages 1-2 dk icinde gunceller)"
