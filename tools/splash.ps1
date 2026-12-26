<#
Steam draws its startup window before any theme loads, so a theme cannot reach it. The picture
in that window is a file in the Steam folder. This script swaps it for the Quartz one.

  powershell -ExecutionPolicy Bypass -File tools\splash.ps1            install
  powershell -ExecutionPolicy Bypass -File tools\splash.ps1 -Restore   undo

A Steam update can put its own picture back. Run the script again if it does.
#>
param(
  [switch]$Restore,
  [string]$Steam = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath
)
$ErrorActionPreference = 'Stop'

if (-not $Steam) { throw 'Steam was not found. Pass its folder with -Steam.' }
$target = Join-Path $Steam 'resource\splash_bg.jpg'
$backup = Join-Path $Steam 'resource\splash_bg.original.jpg'
if (-not (Test-Path $target)) { throw "This Steam version has no $target." }

if ($Restore) {
  if (-not (Test-Path $backup)) { throw 'There is no original to restore.' }
  Move-Item $backup $target -Force
  Write-Host 'The original Steam startup picture is back.'
  return
}

# Steam replaces a file whose size differs from its own. Bytes after the end of a JPEG are ignored,
# so ours is filled up to the same size.
$picture = [IO.File]::ReadAllBytes((Join-Path $PSScriptRoot '..\assets\splash.jpg'))
$size = (Get-Item $target).Length
if ($picture.Length -gt $size) { throw "The Quartz picture is larger than Steam's $size bytes." }
$padded = New-Object byte[] $size
$picture.CopyTo($padded, 0)

$current = [IO.File]::ReadAllBytes($target)
if ([Convert]::ToBase64String($current) -eq [Convert]::ToBase64String($padded)) {
  Write-Host 'The Quartz startup picture is already in place.'
  return
}
# Only our filled up picture ends in a zero byte. An older one of ours must not become the original.
if ($current[-1] -ne 0) { Copy-Item $target $backup -Force }
[IO.File]::WriteAllBytes($target, $padded)
Write-Host 'The Quartz startup picture is in place. It shows the next time Steam starts.'
