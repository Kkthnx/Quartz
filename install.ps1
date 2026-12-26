<#
Installs Quartz from its latest GitHub release. Run it again to update, or with -Uninstall to remove it.
It only writes to Steam\millennium\themes\Quartz.
#>
param(
  [switch]$Uninstall,
  [string]$Steam = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath,
  [string]$Package = 'https://github.com/Kkthnx/Quartz/releases/latest/download/Quartz.zip'
)

$failed = $false
try {
  & {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    $name = 'Quartz'

    if (-not $Steam) { throw 'Steam was not found. Pass its folder with -Steam.' }
    $root = Join-Path $Steam 'millennium'
    $themes = Join-Path $root 'themes'
    if (-not (Test-Path -LiteralPath $themes)) { throw "Quartz needs Millennium, which was not found in $Steam. Get it from https://steambrew.app and start Steam once." }

    $target = Join-Path $themes $name
    $old = Get-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue
    if ($old -and ($old.LinkType -or (Test-Path -LiteralPath (Join-Path $target '.git')))) { throw "$target is a link or a git checkout, so it was left alone." }

    if ($Uninstall) {
      if (-not $old) { Write-Host 'Quartz is not installed.'; return }
      Remove-Item -LiteralPath $target -Recurse -Force
      Write-Host 'Quartz is removed. Restart Steam to see the change.'
      return
    }
    if (Test-Path -LiteralPath (Join-Path $target 'metadata.json')) { throw 'This copy came from the Millennium store. Update it in the Millennium settings.' }

    # Unpacked beside the themes folder, so the last step is a rename on the same drive.
    $work = Join-Path $root ("quartz-install-" + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $work | Out-Null
    try {
      $zip = Join-Path $work 'package.zip'
      if (Test-Path -LiteralPath $Package) { Copy-Item -LiteralPath $Package $zip }
      else {
        Write-Host 'Downloading Quartz...'
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest $Package -OutFile $zip -UseBasicParsing
      }
      Expand-Archive -LiteralPath $zip -DestinationPath $work
      $new = Join-Path $work $name
      $manifest = Join-Path $new 'skin.json'
      if (-not (Test-Path -LiteralPath $manifest)) { throw 'The download is not a Quartz package. Nothing was changed.' }
      $version = (Get-Content -LiteralPath $manifest -Raw -Encoding UTF8 | ConvertFrom-Json).version

      $previous = Join-Path $work 'previous'
      if ($old) { Move-Item -LiteralPath $target $previous }
      try { Move-Item -LiteralPath $new $target }
      catch {
        if (Test-Path -LiteralPath $previous) { Move-Item -LiteralPath $previous $target }
        throw
      }
    }
    finally { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }

    if ($old) { Write-Host "Quartz is updated to $version. Restart Steam to see it." }
    else { Write-Host "Quartz $version is installed. Restart Steam, open the Millennium settings, go to Themes and select Quartz." }
  }
}
catch {
  $failed = $true
  Write-Host $_.Exception.Message -ForegroundColor Red
}
# Started from Explorer, the window would close before anyone could read the result.
if (-not $PSBoundParameters.Count) { [void](Read-Host 'Press Enter to close') }
if ($failed) { exit 1 }
