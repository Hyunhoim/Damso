param([switch]$Physical, [uri]$ApiUrl)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
if ($ApiUrl -and (-not $ApiUrl.IsAbsoluteUri -or $ApiUrl.Scheme -notin @('http', 'https') -or
    -not $ApiUrl.Host -or $ApiUrl.UserInfo -or $ApiUrl.Query -or $ApiUrl.Fragment -or
    $ApiUrl.AbsolutePath.TrimEnd('/').EndsWith('/api/v1'))) {
    throw 'Pass a shared API base URL such as https://damso.example.com (without /api/v1).'
}
$useLocalApi = -not $ApiUrl

if (-not $env:ANDROID_HOME) {
    if ($env:ANDROID_SDK_ROOT) {
        $env:ANDROID_HOME = $env:ANDROID_SDK_ROOT
    } else {
        $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android/Sdk'
    }
}
$adb = Join-Path $env:ANDROID_HOME 'platform-tools/adb.exe'
if (-not (Test-Path -LiteralPath $adb -PathType Leaf)) {
    throw 'Install Android SDK Platform-Tools and set ANDROID_HOME to the SDK Location in Android Studio.'
}
$env:Path = "$(Split-Path -Parent $adb);$env:Path"

if ($Physical) {
    $usbSerial = & $adb -d get-serialno
    $serial = "$usbSerial".Trim()
    if ($LASTEXITCODE -ne 0 -or -not $serial) {
        throw 'Connect one Android phone by USB and approve USB debugging on the phone.'
    }
} else {
    $devices = & $adb devices
    if ($LASTEXITCODE -ne 0) { throw 'adb devices failed.' }
    $emulators = @($devices | ForEach-Object {
        if ($_ -match '^(emulator-\d+)\s+device\s*$') { $Matches[1] }
    })
    if ($emulators.Count -ne 1) {
        throw 'Start exactly one Android emulator in Android Studio Device Manager and wait for its home screen.'
    }
    $serial = $emulators[0]
}
$booted = & $adb -s $serial shell getprop sys.boot_completed
if ($LASTEXITCODE -ne 0 -or "$booted".Trim() -ne '1') {
    throw 'Unlock the Android device, approve USB debugging if prompted, and wait for the home screen.'
}

$mobile = Join-Path $projectRoot 'damso-mobile'
if (Get-NetTCPConnection -LocalPort 8081 -State Listen -ErrorAction SilentlyContinue) {
    throw 'Port 8081 is already in use. Stop the existing web preview or Metro before starting Android.'
}

# Gradle runs in this terminal and does not inherit the IDE's Java settings.
if ($env:JAVA_HOME) {
    $java = Join-Path $env:JAVA_HOME 'bin/java.exe'
    if (-not (Test-Path -LiteralPath $java -PathType Leaf)) {
        throw 'JAVA_HOME does not point to a JDK. Set it to the JDK folder containing bin/java.exe.'
    }
} elseif (-not (Get-Command java.exe -ErrorAction SilentlyContinue)) {
    $studioJdk = Join-Path $env:ProgramFiles 'Android/Android Studio/jbr'
    if (-not (Test-Path -LiteralPath (Join-Path $studioJdk 'bin/java.exe') -PathType Leaf)) {
        throw 'Java was not found. Set JAVA_HOME to your JDK folder or to the jbr folder in your Android Studio installation.'
    }
    $env:JAVA_HOME = $studioJdk
    Write-Host "Using Android Studio JDK: $studioJdk"
}

$node = (Get-Command node.exe).Source
$backend = Join-Path $projectRoot 'damso-server/backend'
$library = Join-Path $projectRoot 'damso-library'
$python = Join-Path $backend '.venv/Scripts/python.exe'
$services = @(
    @{ Name = 'backend'; Port = 8000; Folder = $backend; Executable = $python; Check = $python; Setup = 'Run uv sync --python 3.14 in damso-server/backend first.'; Arguments = @('-X', 'utf8', '-u', 'scripts/run-local.py') },
    @{ Name = 'library'; Port = 5174; Folder = $library; Executable = $node; Check = (Join-Path $library 'node_modules/vite/bin/vite.js'); Setup = 'Run npm.cmd ci --prefix damso-library first.'; Arguments = @('node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5174', '--strictPort') }
)
if (-not $useLocalApi) {
    $services = @($services | Where-Object { $_.Name -ne 'backend' })
    Write-Host "Using shared backend $ApiUrl"
}
$toStart = @($services | Where-Object {
    -not (Get-NetTCPConnection -LocalPort $_.Port -State Listen -ErrorAction SilentlyContinue)
})
foreach ($service in $toStart) {
    if (-not (Test-Path -LiteralPath $service.Check -PathType Leaf)) { throw $service.Setup }
}

$expo = Join-Path $mobile 'node_modules/expo/bin/cli'
if (-not (Test-Path -LiteralPath $expo -PathType Leaf)) {
    throw 'Run npm.cmd ci --prefix damso-mobile first.'
}

foreach ($service in $services) {
    if ($service -notin $toStart) {
        Write-Host "Reusing port $($service.Port) for $($service.Name)."
        continue
    }
    $stdout = Join-Path $service.Folder 'android-preview.log'
    $stderr = Join-Path $service.Folder 'android-preview-error.log'
    Start-Process -FilePath $service.Executable -ArgumentList $service.Arguments -WorkingDirectory $service.Folder -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr
    Write-Host "Starting $($service.Name) on port $($service.Port). Logs: $stdout | $stderr"
}

function Connect-AndroidUsbPort([int]$pcPort, [int[]]$phonePorts) {
    $mappings = & $adb -s $serial reverse --list
    if ($LASTEXITCODE -ne 0) { throw 'Could not list USB port mappings.' }
    foreach ($phonePort in $phonePorts) {
        if ($mappings -match "\btcp:${phonePort}\s+tcp:${pcPort}\s*$") { return $phonePort }
        $connected = & {
            # Windows PowerShell treats stderr from native commands as a PowerShell error.
            $ErrorActionPreference = 'Continue'
            $null = & $adb -s $serial reverse --no-rebind "tcp:$phonePort" "tcp:$pcPort" 2>&1
            $LASTEXITCODE -eq 0
        }
        if ($connected) {
            Write-Host "USB forwarding: phone ${phonePort} -> PC $pcPort"
            return $phonePort
        }
    }
    throw "Could not forward PC port $pcPort. Tried Android ports: $($phonePorts -join ', ')."
}

$devHost = '10.0.2.2'
$apiPort = 8000
$libraryPort = 5174
if ($Physical) {
    $devHost = '127.0.0.1'
    if ($useLocalApi) { $apiPort = Connect-AndroidUsbPort 8000 @(8000, 18000) }
    $libraryPort = Connect-AndroidUsbPort 5174 @(5174, 15174)
    $null = Connect-AndroidUsbPort 8081 @(8081)
    $env:REACT_NATIVE_PACKAGER_HOSTNAME = '127.0.0.1'
    if ($apiPort -ne 8000) {
        Write-Warning 'This phone already uses port 8000. The app API uses 18000; local OAuth redirects registered on port 8000 need that phone port to be freed.'
    }
}
$env:EXPO_PUBLIC_API_URL = if ($useLocalApi) { "http://${devHost}:$apiPort" } else { $ApiUrl.AbsoluteUri.TrimEnd('/') }
$env:EXPO_PUBLIC_LIBRARY_3D_URL = "http://${devHost}:$libraryPort/"
if ($mobile -match '[^\x00-\x7F]') {
    # Gradle codegen needs a physical path, and Ninja repeats it in object paths.
    $hash = [Security.Cryptography.SHA256]::Create()
    try {
        $id = ([BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($projectRoot))) -replace '-').Substring(0, 8).ToLowerInvariant()
        $lock = [BitConverter]::ToString($hash.ComputeHash([IO.File]::ReadAllBytes((Join-Path $mobile 'package-lock.json'))))
    } finally { $hash.Dispose() }
    $driveRoot = [IO.Path]::GetPathRoot($projectRoot)
    $stage = [IO.Path]::GetFullPath((Join-Path $driveRoot "da-$id"))
    $buildMobile = Join-Path $stage 'm'
    if ($stage -match '[^\x00-\x7F]' -or [IO.Path]::GetDirectoryName($stage) -ne $driveRoot) {
        throw 'Run this script in a short ASCII-only checkout such as C:\src\Damso.'
    }
    $marker = Join-Path $stage 'source.txt'
    if (-not (Test-Path -LiteralPath $stage)) {
        New-Item -ItemType Directory -Path $stage | Out-Null
        Set-Content -LiteralPath $marker -Value $projectRoot -Encoding UTF8
    }
    foreach ($path in @($stage, $buildMobile)) {
        if ((Test-Path -LiteralPath $path) -and (Get-Item -LiteralPath $path -Force).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
            throw "The Android build cache cannot be a link: $path"
        }
    }
    if (-not (Test-Path -LiteralPath $marker) -or (Get-Content -LiteralPath $marker -Raw -Encoding UTF8).Trim() -ne $projectRoot) {
        throw "The Android build cache belongs to a different project: $stage"
    }
    Write-Host "Syncing mobile source to $buildMobile"
    & robocopy.exe $mobile $buildMobile /MIR /XJ /R:2 /W:1 /NFL /NDL /NJH /NJS /NP /XD .git .expo .gradle .cxx .kotlin node_modules build dist tmp /XF local.properties '*.log'
    if ($LASTEXITCODE -ge 8) { throw "Could not sync Android build source (Robocopy $LASTEXITCODE)." }
    $mobile = $buildMobile
    $installed = Join-Path $stage 'npm-lock.txt'
    if (-not (Test-Path -LiteralPath (Join-Path $mobile 'node_modules/expo/bin/cli')) -or
        -not (Test-Path -LiteralPath $installed) -or (Get-Content -LiteralPath $installed -Raw).Trim() -ne $lock) {
        & npm.cmd ci --prefix $mobile --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw "Installing Android build dependencies failed (exit $LASTEXITCODE)." }
        Set-Content -LiteralPath $installed -Value $lock
    }
}
$expo = Join-Path $mobile 'node_modules/expo/bin/cli'
Push-Location -LiteralPath $mobile
try {
    # Apply Expo config changes even when an Android project already exists.
    & $node $expo prebuild --platform android --no-install
    if ($LASTEXITCODE -ne 0) { throw "Generating the Android build files failed (exit $LASTEXITCODE)." }
} finally { Pop-Location }
if ($mobile -eq $buildMobile) {
    $appGradle = Join-Path $mobile 'android/app/build.gradle'
    # Hash long CMake object paths in the build copy to stay below Ninja's Windows limit.
    if (-not (Select-String -LiteralPath $appGradle -SimpleMatch '-DCMAKE_OBJECT_PATH_MAX=' -Quiet)) {
        Add-Content -LiteralPath $appGradle -Value @'

android {
    externalNativeBuild {
        cmake {
            buildStagingDirectory new File(rootProject.projectDir.parentFile.parentFile, "c")
        }
    }
    defaultConfig {
        externalNativeBuild {
            cmake {
                arguments "-DCMAKE_OBJECT_PATH_MAX=250"
            }
        }
    }
}
'@
    }
}
Push-Location -LiteralPath $mobile
try {
    & $node $expo run:android --device $serial
    if ($LASTEXITCODE -ne 0) {
        throw "Expo Android build failed (exit $LASTEXITCODE). See the Expo/Gradle output above for the first error."
    }
} finally {
    Pop-Location
}
