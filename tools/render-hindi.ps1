$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

node (Join-Path $PSScriptRoot 'gen-hindi.mjs')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$layoutPath = Join-Path $root 'data\hindi-layout.json'
$layout = Get-Content -Raw -Encoding UTF8 $layoutPath | ConvertFrom-Json

Add-Type -AssemblyName System.Drawing

foreach ($doc in $layout.documents) {
  $bmp = New-Object System.Drawing.Bitmap(1000, 1400)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $g.Clear([System.Drawing.Color]::White)
  foreach ($ln in $doc.lines) {
    $f = New-Object System.Drawing.Font('Nirmala UI', [float]$ln.size)
    $brush = [System.Drawing.Brushes]::Black
    $g.DrawString([string]$ln.text, $f, $brush, [float]$ln.x, [float]$ln.y)
    $f.Dispose()
  }
  foreach ($r in $doc.rects) {
    $pen = [System.Drawing.Pens]::Black
    $g.DrawRectangle($pen, [float]$r.x, [float]$r.y, [float]$r.w, [float]$r.h)
  }
  $g.Dispose()
  $outDir = Split-Path -Parent $doc.file
  New-Item -ItemType Directory -Force -Path $outDir | Out-Null
  $bmp.Save($doc.file, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Host ("Rendered " + $doc.file)
}
Write-Host "Hindi rendering complete"
