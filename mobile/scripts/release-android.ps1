<#
  Builds a signed release APK of PlayPool for Android.

  Usage (from the repo root or mobile/):
    powershell -File mobile/scripts/release-android.ps1                 # arm64-v8a only (default)
    powershell -File mobile/scripts/release-android.ps1 -Abis arm64-v8a,armeabi-v7a

  Requirements
    - mobile/.env.local sets EXPO_PUBLIC_PLAYPOOL_API_URL to your deployed HTTPS API (baked into the app).
    - A release keystore described by %USERPROFILE%\.playpool\keystore.properties (never committed).
    - mobile/.expo/android-tools holds the JDK/SDK/Gradle toolchain (created by the earlier dev-client setup),
      or ANDROID_HOME / JAVA_HOME are already set.

  Why the P: drive: Windows' 260-character path limit breaks the C++ (ninja) step of React Native builds
  when the repo lives in a deep folder, so the build runs from a short virtual drive.
#>
param(
  [string[]]$Abis = @('arm64-v8a'),
  [string]$Drive = 'P:'
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path

$envFile = Join-Path $repo 'mobile\.env.local'
if (-not (Select-String -Path $envFile -Pattern '^EXPO_PUBLIC_PLAYPOOL_API_URL=https://' -Quiet)) {
  throw 'mobile/.env.local must set EXPO_PUBLIC_PLAYPOOL_API_URL to an https:// address for release builds.'
}
$props = Join-Path $env:USERPROFILE '.playpool\keystore.properties'
if (-not (Test-Path $props)) { throw "Missing $props. See mobile/README.md (Release builds)." }

$tools = Join-Path $repo 'mobile\.expo\android-tools'
if (Test-Path $tools) {
  $env:ANDROID_HOME = "$tools\sdk"; $env:ANDROID_SDK_ROOT = "$tools\sdk"
  $env:JAVA_HOME = "$tools\jdk"; $env:GRADLE_USER_HOME = "$tools\gradle"
  $env:Path = "$tools\platform-tools;$tools\jdk\bin;" + $env:Path
}

cmd /c "subst $Drive /D" 2>$null | Out-Null
cmd /c "subst $Drive `"$repo`""
try {
  Set-Location "$Drive\mobile\android"
  $env:NODE_ENV = 'production'
  & .\gradlew.bat app:assembleRelease -x lint -x test --build-cache "-PreactNativeArchitectures=$($Abis -join ',')"
  if ($LASTEXITCODE -ne 0) { throw "Gradle failed with exit code $LASTEXITCODE" }
  $apk = Join-Path $repo 'mobile\android\app\build\outputs\apk\release'
  Get-ChildItem $apk -Filter *.apk | ForEach-Object { "{0}  {1:N1} MB" -f $_.FullName, ($_.Length / 1MB) }
} finally {
  Set-Location $repo
  cmd /c "subst $Drive /D" | Out-Null
}
