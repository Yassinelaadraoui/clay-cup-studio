param([string]$ModelPath)
$ErrorActionPreference = 'Stop'
try {
    if (-not $ModelPath) {
        Add-Type -AssemblyName System.Windows.Forms
        $dlg = [System.Windows.Forms.OpenFileDialog]::new()
        $dlg.Title = 'Choose a Clay Cup Studio GLB'
        $dlg.Filter = 'glTF model (*.glb;*.gltf)|*.glb;*.gltf'
        if ($dlg.ShowDialog() -ne 'OK') { exit 0 }
        $ModelPath = $dlg.FileName
    }
    $model = Get-Item -LiteralPath $ModelPath
    if ($model.PSIsContainer -or $model.Extension -notin @('.glb','.gltf')) { throw 'Choose a GLB or glTF file.' }
    $app = Get-Command blender.exe -ErrorAction SilentlyContinue | Select-Object -First 1
    $exe = if ($app) { $app.Source } else {
        $folder = Join-Path $env:ProgramFiles 'Blender Foundation'
        if (Test-Path -LiteralPath $folder) {
            Get-ChildItem -LiteralPath $folder -Directory | Sort-Object Name -Descending |
                ForEach-Object { Join-Path $_.FullName 'blender.exe' } |
                Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
        }
    }
    if (-not $exe) { throw 'Blender was not found. Install Blender or put blender.exe on PATH.' }
    $script = Join-Path $PSScriptRoot 'glb-to-blend.py'
    & $exe --background --factory-startup --disable-autoexec --python-exit-code 1 --python $script -- $model.FullName
    exit $LASTEXITCODE
} catch { Write-Error $_; exit 1 }
