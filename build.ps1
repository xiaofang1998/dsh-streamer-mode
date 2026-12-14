param([switch]$Verify)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$flags = @('/target:winexe','/platform:x64','/nologo','/codepage:65001','/optimize+', '/reference:Microsoft.Web.WebView2.Core.dll', '/reference:Microsoft.Web.WebView2.WinForms.dll')
if ($Verify) { $flags += '/define:VERIFY','/out:VerifyViewer.exe' } else { $flags += '/out:Viewer.exe' }
& "$env:windir/Microsoft.NET/Framework64/v4.0.30319/csc.exe" @flags Viewer.cs
if ($LASTEXITCODE) { throw 'Viewer build failed' }
