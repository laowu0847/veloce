param(
    [string]$WebsiteUrl = 'http://127.0.0.1:4174/login'
)
$ErrorActionPreference = 'Stop'
$uri = [Uri]::new($WebsiteUrl, [UriKind]::Absolute)
if (($uri.Scheme -ne 'https' -and -not ($uri.Scheme -eq 'http' -and $uri.IsLoopback)) -or $uri.UserInfo) {
    throw '下載版的網站網址必須是 HTTPS，或本機 HTTP。'
}
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $compiler)) {
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe'
}
if (-not (Test-Path -LiteralPath $compiler)) { throw '找不到 Windows .NET Framework C# 編譯器。' }
$project = Split-Path -Parent $PSScriptRoot
$download = Join-Path $project 'public\downloads'
$scratch = Join-Path $project 'dist\launcher'
New-Item -ItemType Directory -Force -Path $download,$scratch | Out-Null
$config = Join-Path $scratch 'Website.g.cs'
$safe = $uri.AbsoluteUri.Replace('\','\\').Replace('"','\"')
('internal static partial class Launcher { private const string WebsiteUrl = "' + $safe + '"; }') |
    Set-Content -LiteralPath $config -Encoding utf8
$exe = Join-Path $download 'Veloce-Desktop.exe'
& $compiler /nologo /target:winexe /platform:anycpu /optimize+ /reference:System.Windows.Forms.dll "/out:$exe" (Join-Path $PSScriptRoot 'Launcher.cs') $config
if ($LASTEXITCODE -ne 0) { throw "Windows 啟動器建置失敗，結束代碼 $LASTEXITCODE。" }
$uri.GetLeftPart([UriPartial]::Authority) | Set-Content -LiteralPath (Join-Path $download 'desktop.origin') -Encoding utf8
Get-Item -LiteralPath $exe

