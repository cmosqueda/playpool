<#
  Builds a signed release APK of PlayPool for Android.

  Usage:
    powershell -File mobile/scripts/release-android.ps1                              # arm64-v8a only (default)
    powershell -File mobile/scripts/release-android.ps1 -Abis arm64-v8a,armeabi-v7a

  What it does
    1. Clones/updates the repo into a SHORT real folder (default C:\pp) and installs dependencies there.
       Windows' 260-character path limit breaks the C++ (ninja) step of React Native builds in deep folders,
       and a `subst` drive does not help because Node resolves it back to the long path.
    2. Copies mobile/.env.local (must set EXPO_PUBLIC_PLAYPOOL_API_URL to your https:// API; it is baked in).
    3. Generates the native Android project and signs the release build with the key described by
       %USERPROFILE%\.playpool\keystore.properties (never committed; see mobile/README.md).
    4. Prints the APK path and size.

  The build uses the committed `main` of this repo, so commit and merge what you want released first.
  Toolchain: mobile/.expo/android-tools (JDK, SDK, Gradle) of the source repo, or an existing ANDROID_HOME/JAVA_HOME.
#>
param(
  [string[]]$Abis = @('arm64-v8a'),
  [string]$Root = 'C:\pp',
  [string]$Branch = 'main'
)
$ErrorActionPreference = 'Stop'
$source = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path

$envFile = Join-Path $source 'mobile\.env.local'
if (-not (Select-String -Path $envFile -Pattern '^EXPO_PUBLIC_PLAYPOOL_API_URL=https://' -Quiet)) {
  throw 'mobile/.env.local must set EXPO_PUBLIC_PLAYPOOL_API_URL to an https:// address for release builds.'
}
$props = Join-Path $env:USERPROFILE '.playpool\keystore.properties'
if (-not (Test-Path $props)) { throw "Missing $props. See mobile/README.md (Release builds)." }

$tools = Join-Path $source 'mobile\.expo\android-tools'
if (Test-Path $tools) {
  $env:ANDROID_HOME = "$tools\sdk"; $env:ANDROID_SDK_ROOT = "$tools\sdk"
  $env:JAVA_HOME = "$tools\jdk"; $env:GRADLE_USER_HOME = "$tools\gradle"
  $env:Path = "$tools\platform-tools;$tools\jdk\bin;" + $env:Path
}

# 1. short clone
if (-not (Test-Path (Join-Path $Root '.git'))) {
  git clone --quiet $source $Root
  if ($LASTEXITCODE -ne 0) { throw 'git clone failed' }
}
Push-Location $Root
try {
  git fetch --quiet $source $Branch
  git checkout --quiet --force FETCH_HEAD
  Copy-Item $envFile (Join-Path $Root 'mobile\.env.local') -Force
  if (-not (Test-Path (Join-Path $Root 'node_modules'))) {
    npm ci --silent
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
  }

  # 3. native project + signing
  $env:CI = '1'
  $ErrorActionPreference = 'Continue'
  Push-Location (Join-Path $Root 'mobile')
  npx expo prebuild --platform android --no-install --clean *> $null
  Pop-Location
  $ErrorActionPreference = 'Stop'
  $gradle = Join-Path $Root 'mobile\android\app\build.gradle'
  if (-not (Test-Path $gradle)) { throw 'expo prebuild did not create the Android project.' }
  $text = [IO.File]::ReadAllText($gradle)
  if ($text -notmatch 'playpoolKeystore') {
    $signing = @'
    def playpoolKeystore = new Properties()
    def playpoolKeystoreFile = new File(System.getProperty('user.home'), '.playpool/keystore.properties')
    if (playpoolKeystoreFile.exists()) { playpoolKeystoreFile.withInputStream { playpoolKeystore.load(it) } }
    signingConfigs {
        release {
            if (playpoolKeystore.getProperty('storeFile')) {
                storeFile file(playpoolKeystore.getProperty('storeFile'))
                storePassword playpoolKeystore.getProperty('storePassword')
                keyAlias playpoolKeystore.getProperty('keyAlias')
                keyPassword playpoolKeystore.getProperty('keyPassword')
            }
        }
'@
    $text = $text.Replace("    signingConfigs {`n", $signing + "`n")
    $text = $text -replace '(release \{[^}]*?)signingConfig signingConfigs\.debug', '$1signingConfig playpoolKeystore.getProperty(''storeFile'') ? signingConfigs.release : signingConfigs.debug'
    [IO.File]::WriteAllText($gradle, $text)
  }

  Set-Location (Join-Path $Root 'mobile\android')
  $env:NODE_ENV = 'production'
  & .\gradlew.bat app:assembleRelease -x lint -x test --build-cache "-PreactNativeArchitectures=$($Abis -join ',')"
  if ($LASTEXITCODE -ne 0) { throw "Gradle failed with exit code $LASTEXITCODE" }
  Get-ChildItem (Join-Path $Root 'mobile\android\app\build\outputs\apk\release') -Filter *.apk |
    ForEach-Object { "{0}  {1:N1} MB" -f $_.FullName, ($_.Length / 1MB) }
} finally {
  Pop-Location
}
