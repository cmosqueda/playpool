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
  Toolchain: copied once from mobile/.expo/android-tools to a short path (default C:\at).
#>
param(
  [string[]]$Abis = @('arm64-v8a'),
  [string]$Root = 'C:\pp',
  [string]$Tools = 'C:\at',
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

# The JDK/SDK/Gradle cache must also live at a short path: Gradle's cache is part of C++ include paths.
$srcTools = Join-Path $source 'mobile\.expo\android-tools'
if (-not (Test-Path $Tools) -and (Test-Path $srcTools)) {
  robocopy $srcTools $Tools /E /MT:16 /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
}
if (Test-Path $Tools) {
  $env:ANDROID_HOME = "$Tools\sdk"; $env:ANDROID_SDK_ROOT = "$Tools\sdk"
  $env:JAVA_HOME = "$Tools\jdk"; $env:GRADLE_USER_HOME = "$Tools\gradle"
  $env:Path = "$Tools\platform-tools;$Tools\jdk\bin;" + $env:Path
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
  # Reinstall whenever the lockfile changed since the last install (a new native module otherwise breaks the build).
  $stamp = Join-Path $Root 'node_modules\.playpool-lock'
  $lockHash = (Get-FileHash (Join-Path $Root 'package-lock.json')).Hash
  if (-not (Test-Path $stamp) -or (Get-Content $stamp -Raw).Trim() -ne $lockHash) {
    npm ci --silent
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
    Set-Content -Path $stamp -Value $lockHash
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

  if ($text -notmatch 'CMAKE_OBJECT_PATH_MAX') {
    $text = [IO.File]::ReadAllText($gradle)
    $cmake = "    defaultConfig {`n        externalNativeBuild {`n            cmake {`n                // Windows 260-character limit: hash long object paths instead of mirroring the source tree.`n                arguments `"-DCMAKE_OBJECT_PATH_MAX=120`"`n            }`n        }`n"
    $text = $text.Replace("    defaultConfig {`n", $cmake)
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
