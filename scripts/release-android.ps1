<#
  Builds a signed release APK of the PlayPool Capacitor app.

  Usage:
    powershell -File scripts/release-android.ps1 -VersionCode 2
    powershell -File scripts/release-android.ps1 -VersionCode 2 -Bundle     # also builds an .aab for Play Store

  What it does
    1. Builds the web app (VITE_PLAYPOOL_API_ORIGIN from .env.local is baked in; default is the production API).
    2. Syncs it into android/ and runs Gradle assembleRelease.
    3. Signs with %USERPROFILE%\.playpool\keystore.properties (never committed; same file the Expo app used).
    4. Prints the output path and size.

  VersionCode must increase on every release that installs over a previous one. versionName comes from package.json.
  Toolchain: JDK 21 + Android SDK 36. Set -Tools to a folder containing jdk\ and sdk\ (and optionally gradle\),
  or set JAVA_HOME / ANDROID_HOME yourself. Default: C:\at if it exists.
#>
param(
  [Parameter(Mandatory = $true)][int]$VersionCode,
  [string]$Tools = 'C:\at',
  [switch]$Bundle
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

$props = Join-Path $env:USERPROFILE '.playpool\keystore.properties'
if (-not (Test-Path $props)) { throw "Missing $props. Create a release keystore first (see README, Release builds)." }

if (Test-Path $Tools) {
  $env:ANDROID_HOME = "$Tools\sdk"; $env:ANDROID_SDK_ROOT = "$Tools\sdk"
  $env:JAVA_HOME = "$Tools\jdk"; $env:GRADLE_USER_HOME = "$Tools\gradle"
}
if (-not $env:JAVA_HOME -or -not (Test-Path (Join-Path $env:JAVA_HOME 'bin\java.exe'))) { throw 'JAVA_HOME must point to a JDK 21.' }
if (-not $env:ANDROID_HOME) { throw 'ANDROID_HOME must point to the Android SDK.' }

Push-Location $root
try {
  npm ci --silent
  if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
  npm run android:sync
  if ($LASTEXITCODE -ne 0) { throw 'web build or cap sync failed' }

  Push-Location android
  $tasks = @('assembleRelease')
  if ($Bundle) { $tasks += 'bundleRelease' }
  & .\gradlew.bat @tasks "-PversionCode=$VersionCode" -x lint -x test
  if ($LASTEXITCODE -ne 0) { throw "Gradle failed with exit code $LASTEXITCODE" }
  Pop-Location

  Get-ChildItem (Join-Path $root 'android\app\build\outputs') -Recurse -Include *.apk, *.aab |
    Where-Object { $_.FullName -match 'release' } |
    ForEach-Object { "{0}  {1:N1} MB" -f $_.FullName, ($_.Length / 1MB) }
} finally {
  Pop-Location
}
