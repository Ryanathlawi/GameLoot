param([string]$Repo = 'Ryanathlawi/GameLoot')
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$here = $PSScriptRoot
$version = (Get-Content "$here\package.json" -Raw | ConvertFrom-Json).version
$work = Join-Path ([IO.Path]::GetTempPath()) ("gamescollect-" + [guid]::NewGuid().ToString('N'))
$stage = "$work\GamesCollect"
$dist = "$here\dist"
$framework = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$tar = "$env:WINDIR\System32\tar.exe"
New-Item -ItemType Directory -Force "$stage\runtime", "$stage\node_modules", $dist | Out-Null

function Invoke-Tool([string]$exe, [string[]]$arguments) {
    & $exe @arguments
    if ($LASTEXITCODE -ne 0) { throw "$exe failed with code $LASTEXITCODE" }
}

function New-Exe([string]$out, [string]$title, [string[]]$arguments) {
    $info = "$work\info.cs"
    Set-Content $info -Encoding utf8 -Value @"
using System.Reflection;
[assembly: AssemblyTitle("$title")]
[assembly: AssemblyProduct("GamesCollect")]
[assembly: AssemblyCompany("Ryanathlawi")]
[assembly: AssemblyCopyright("Ryanathlawi - GPL-3.0")]
[assembly: AssemblyVersion("$version.0")]
[assembly: AssemblyFileVersion("$version.0")]
"@
    Invoke-Tool "$framework\csc.exe" (@('/nologo', '/target:winexe', '/optimize+', '/codepage:65001', "/win32icon:$here\app\icon.ico", "/out:$out", $info) + $arguments)
}

$wpf = @('PresentationFramework', 'PresentationCore', 'WindowsBase') | ForEach-Object { "/r:$framework\WPF\$_.dll" }
$setup = $wpf + @('/r:System.Xaml.dll', '/r:System.IO.Compression.dll', '/r:Microsoft.CSharp.dll', '/r:System.Windows.Forms.dll', "/resource:$here\windows\setup\Setup.xaml,Setup.xaml", "$here\windows\setup\Setup.cs")

$base = 'https://nodejs.org/dist/latest-v22.x'
$sums = (Invoke-WebRequest "$base/SHASUMS256.txt" -UseBasicParsing).Content
if ($sums -is [byte[]]) { $sums = [Text.Encoding]::UTF8.GetString($sums) }
$match = [regex]::Match($sums, '(?m)^([0-9a-f]{64})\s+(node-v[\d.]+-win-x64\.zip)\s*$')
if (-not $match.Success) { throw 'Node checksum not found' }
$nodeZip = $match.Groups[2].Value
Invoke-WebRequest "$base/$nodeZip" -OutFile "$work\$nodeZip" -UseBasicParsing
if ((Get-FileHash "$work\$nodeZip" -Algorithm SHA256).Hash -ne $match.Groups[1].Value) { throw 'Node checksum mismatch' }
$nodeDir = $nodeZip -replace '\.zip$', ''
Invoke-Tool $tar @('-xf', "$work\$nodeZip", '-C', $work, "$nodeDir/node.exe", "$nodeDir/LICENSE")
Move-Item "$work\$nodeDir\node.exe" "$stage\runtime\gamescollect-engine.exe"
Move-Item "$work\$nodeDir\LICENSE" "$stage\runtime\NODE-LICENSE.txt"

New-Exe "$stage\GamesCollect.exe" 'GamesCollect' @('/r:System.Windows.Forms.dll', "$here\windows\launcher\Launcher.cs")
Copy-Item "$here\app", "$here\extension" $stage -Recurse
Copy-Item "$here\node_modules\playwright-core" "$stage\node_modules" -Recurse
Copy-Item "$here\package.json", "$here\windows\GamesCollect-debug.cmd", "$here\windows\README-AR.txt" $stage
Copy-Item "$here\..\LICENSE" "$stage\LICENSE.txt"
[IO.File]::WriteAllText("$stage\app\update.json", (@{repo = $Repo} | ConvertTo-Json -Compress))

Get-ChildItem $dist | Remove-Item -Recurse -Force
Invoke-Tool $tar @('-a', '-cf', "$dist\GamesCollect-Windows.zip", '-C', $work, 'GamesCollect')

New-Exe "$stage\Uninstall.exe" 'GamesCollect Uninstall' $setup
Push-Location $stage
Invoke-Tool $tar (@('-a', '-cf', "$work\payload.zip") + (Get-ChildItem -Name))
Pop-Location
New-Exe "$dist\GamesCollect-Setup.exe" 'GamesCollect Setup' ($setup + @("/resource:$work\payload.zip,payload.zip", "/resource:$here\..\LICENSE,LICENSE"))

$hash = (Get-FileHash "$dist\GamesCollect-Setup.exe" -Algorithm SHA256).Hash.ToLower()
[IO.File]::WriteAllText("$dist\latest.json", (@{version = $version; sha256 = @{'GamesCollect-Setup.exe' = $hash}} | ConvertTo-Json))
Remove-Item $work -Recurse -Force
Get-ChildItem $dist | ForEach-Object { '{0}  {1:N1} MB' -f $_.Name, ($_.Length / 1MB) }
