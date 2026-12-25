# Uploads the AI Image Pack ZIPs to the private R2 bucket the shop delivers downloads from.
# Run from the AssetBench folder:  powershell -ExecutionPolicy Bypass -File scripts\upload-image-packs.ps1
# A pack is only downloadable after its ZIP is uploaded (see src/shared/config/imagePacks.js).

$ErrorActionPreference = 'Stop'
$dir = Join-Path $PSScriptRoot '..\outputs\image-packs-for-sale'
$zips = Get-ChildItem -Path $dir -Filter 'ai-images-*.zip'
if (-not $zips) { Write-Host "No ai-images-*.zip files found in $dir"; exit 1 }

foreach ($z in $zips) {
  Write-Host "Uploading $($z.Name) ($([math]::Round($z.Length / 1MB, 1)) MB)..."
  npx wrangler r2 object put "assetbench-packs/packs/$($z.Name)" --file "$($z.FullName)" --content-type application/zip --remote
  if ($LASTEXITCODE -ne 0) { Write-Host "Upload failed for $($z.Name)"; exit $LASTEXITCODE }
}
Write-Host "All $($zips.Count) packs uploaded."
