<#
.SYNOPSIS
  Candado de permisos de Windows para la carpeta de conocimiento de tu base BT.

.DESCRIPTION
  Deja como propietario al grupo Administradores y da a la cuenta del usuario solo
  lectura en toda la raiz, salvo en las zonas de escritura libre: buzon, metricas y
  registro. Un proceso normal (sin elevar) no puede cambiar el resto ni los permisos.
  Cerrar, Abrir y Aplicar exigen un proceso elevado y, elevado, el script se niega a
  correr si PowerShell no se abrio con -NoProfile.
  Con -Simular no se cambia nada: solo se imprimen, con el prefijo "[simular] ", los
  comandos y copias que se harian.
  Para las acciones elevadas NO abras antes una ventana de PowerShell ni de cmd (ambas ejecutan
  configuracion del usuario al abrirse). Pulsa Win+R, escribe el comando completo y lanzalo con
  Ctrl+Mayus+Enter para que arranque directamente como administrador:
    powershell -NoProfile -ExecutionPolicy Bypass -File "<Raiz>\herramientas\candado.ps1" -Accion <accion>

.EXAMPLE
  candado.ps1 -Accion Estado
  Desde una terminal NORMAL: dice si el candado esta puesto, si la carpeta se puede
  sustituir desde su padre y si el skill instalado es igual a la fuente.
  Codigo 0 si todo esta bien, 3 en otro caso.

.EXAMPLE
  candado.ps1 -Accion Cerrar [-Simular]
  Pone el candado (terminal elevada). Con -Simular solo muestra los comandos.

.EXAMPLE
  candado.ps1 -Accion Abrir [-Simular]
  Quita el candado: la cuenta del usuario vuelve a poder modificar toda la raiz.

.EXAMPLE
  candado.ps1 -Accion Aplicar -Origen <Raiz>\buzon\_curacion\<carpeta> [-Mensaje <texto>] [-Simular]
  Revisa y aplica cambios ya curados sobre la raiz (terminal elevada). Pide escribir APLICAR.

.NOTES
  LIMITES (lo que el candado NO cubre):
  - Un programa que ya tenga permisos de administrador puede cambiarlo todo.
  - Si la carpeta vive donde la cuenta normal puede borrar, se puede renombrar y sustituir entera.
  - La copia instalada del skill solo se vigila: un reemplazo se detecta con Estado, no se impide.
  - Entre la busqueda de enlaces y el cambio de permisos de Cerrar alguien podria crear uno.
  - Las zonas libres (buzon, metricas, registro) siguen siendo escribibles por diseno.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('Estado', 'Cerrar', 'Abrir', 'Aplicar')]
    [string]$Accion,
    [string]$Origen,
    [string]$Mensaje,
    [switch]$Simular,
    [string]$Raiz,
    [string]$Usuario
)

# Sin carga automatica de modulos: un modulo plantado en la carpeta del usuario podria
# sustituir Write-Host, Read-Host, etc. Se cargan los integrados por ruta completa.
$PSModuleAutoLoadingPreference = 'None'
foreach ($m in @('Microsoft.PowerShell.Utility', 'Microsoft.PowerShell.Management', 'Microsoft.PowerShell.Security')) {
    try { Import-Module -Name ($PSHOME + '\Modules\' + $m + '\' + $m + '.psd1') -ErrorAction Stop }
    catch { [Console]::WriteLine('ERROR: no se pudo cargar el modulo integrado ' + $m + '. No se hizo nada.'); exit 1 }
}
# Salida en UTF-8: la de git y el contenido de los archivos (UTF-8) se ven con sus acentos.
$Utf8 = New-Object Text.UTF8Encoding($false)
try { [Console]::OutputEncoding = $Utf8 } catch { }
$OutputEncoding = $Utf8
$ErrorActionPreference = 'Stop'
$Zonas = @('buzon', 'metricas', 'registro')
# La cuenta sale del token del proceso, no de variables de entorno (que un proceso normal puede cambiar).
if (-not $Usuario) { $Usuario = [Security.Principal.WindowsIdentity]::GetCurrent().Name }
if (-not $Raiz) { $Raiz = Split-Path -Parent $PSScriptRoot }  # en PS 5.1 $PSScriptRoot esta vacio dentro de param()
$Raiz = [IO.Path]::GetFullPath($Raiz).TrimEnd('\')
# El slug (nombre corto de la skill) sale de bt.config.json, que escribe setup.mjs al crear la base.
$Slug = $null
$ArchivoConfig = Join-Path $Raiz 'bt.config.json'
if (Test-Path -LiteralPath $ArchivoConfig -PathType Leaf) {
    try { $Slug = [string](ConvertFrom-Json -InputObject (Get-Content -LiteralPath $ArchivoConfig -Raw -Encoding UTF8)).slug } catch { $Slug = $null }
}
if (-not $Slug -or $Slug.Length -gt 40 -or $Slug -ceq 'bt' -or $Slug -cnotmatch '^[a-z0-9]+(-[a-z0-9]+)*$') {
    [Console]::WriteLine('ERROR: no hay un slug valido en bt.config.json dentro de ' + $Raiz + '. No se hizo nada.')
    exit 1
}
$SkillInstDir = Join-Path ([Environment]::GetFolderPath('UserProfile')) ('.claude\skills\' + $Slug)
$SkillInst = Join-Path $SkillInstDir 'SKILL.md'
$SkillRel = 'skill\' + $Slug + '\SKILL.md'
$SkillFuente = Join-Path $Raiz $SkillRel
$EsGit = Test-Path -LiteralPath (Join-Path $Raiz '.git')
$Ign = [StringComparison]::OrdinalIgnoreCase
$SidAdmins = 'S-1-5-32-544'

# Ejecutables externos solo por ruta absoluta; nunca por PATH.
$Icacls = Join-Path ([Environment]::SystemDirectory) 'icacls.exe'
$GitExe = $null
foreach ($pf in @([Environment]::GetFolderPath('ProgramFiles'), [Environment]::GetFolderPath('ProgramFilesX86'))) {
    if (-not $GitExe -and $pf -and (Test-Path -LiteralPath (Join-Path $pf 'Git\cmd\git.exe') -PathType Leaf)) {
        $GitExe = Join-Path $pf 'Git\cmd\git.exe'
    }
}
$GitOpc = @('-c', 'core.hooksPath=NUL', '-c', 'core.fsmonitor=false', '-c', 'commit.gpgsign=false', '-c', 'diff.external=')

function Test-Elevado {
    $p = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
    return $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Write-Paso([string]$Texto) {
    if ($Simular) { Write-Host ('[simular] ' + $Texto) } else { Write-Host $Texto }
}

function Invoke-Icacls([string[]]$Argumentos) {
    $partes = foreach ($a in $Argumentos) { if ($a.StartsWith('/')) { $a } else { '"' + $a + '"' } }
    $linea = '"' + $Icacls + '" ' + ($partes -join ' ')
    if ($Simular) { Write-Host ('[simular] ' + $linea); return }
    Write-Host ('> ' + $linea)
    & $Icacls @Argumentos
    if ($LASTEXITCODE -ne 0) {
        Write-Host ('ERROR: icacls fallo con codigo ' + $LASTEXITCODE + '. El script se detiene aqui.')
        Write-Host 'Los pasos anteriores ya se aplicaron; revisa con -Accion Estado o vuelve a ejecutar la accion.'
        exit 1
    }
}

# git con entorno saneado: sin configuracion global ni de sistema, sin hooks, sin programas externos.
# Durante la llamada se quitan TODAS las variables GIT_* (incluye GIT_EXEC_PATH, GIT_DIR, GIT_WORK_TREE,
# GIT_INDEX_FILE, GIT_EXTERNAL_DIFF, GIT_PAGER, GIT_EDITOR, GIT_SSH*, GIT_ASKPASS, GIT_TEMPLATE_DIR,
# GIT_CONFIG_COUNT/KEY_*/VALUE_*, GIT_CONFIG_PARAMETERS, GIT_COMMON_DIR) y PAGER y EDITOR; luego se restauran.
function Invoke-Git([string[]]$Argumentos) {
    $nombres = @('PAGER', 'EDITOR', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM')
    foreach ($n in @([Environment]::GetEnvironmentVariables().Keys)) { if ($n -like 'GIT_*') { $nombres += $n } }
    $guardado = @{}
    foreach ($n in $nombres) {
        if ($guardado.ContainsKey($n)) { continue }
        $guardado[$n] = [Environment]::GetEnvironmentVariable($n); [Environment]::SetEnvironmentVariable($n, $null)
    }
    [Environment]::SetEnvironmentVariable('GIT_CONFIG_GLOBAL', 'NUL')
    [Environment]::SetEnvironmentVariable('GIT_CONFIG_NOSYSTEM', '1')
    try { & $GitExe @GitOpc @Argumentos }
    finally { foreach ($n in $guardado.Keys) { [Environment]::SetEnvironmentVariable($n, $guardado[$n]) } }
}

function Lock-Carpeta([string]$Ruta) {
    Invoke-Icacls @($Ruta, '/setowner', '*S-1-5-32-544', '/T', '/C', '/Q')
    Invoke-Icacls @($Ruta, '/inheritance:r', '/Q')
    Invoke-Icacls @($Ruta, '/grant:r', '*S-1-5-32-544:(OI)(CI)F', '*S-1-5-18:(OI)(CI)F', ($Usuario + ':(OI)(CI)RX'), '/Q')
}

# Lista enlaces simbolicos y junctions (ReparsePoint) sin entrar en ellos.
function Find-Enlaces([string]$Base) {
    $inicio = New-Object IO.DirectoryInfo($Base)
    if ($inicio.Attributes -band [IO.FileAttributes]::ReparsePoint) { return $inicio.FullName }
    $pend = New-Object Collections.Stack
    $pend.Push($inicio)
    while ($pend.Count -gt 0) {
        foreach ($i in $pend.Pop().GetFileSystemInfos()) {
            if ($i.Attributes -band [IO.FileAttributes]::ReparsePoint) { $i.FullName }
            elseif ($i -is [IO.DirectoryInfo]) { $pend.Push($i) }
        }
    }
}

function Test-Escritura([string]$Dir) {
    if (-not (Test-Path -LiteralPath $Dir -PathType Container)) { return 'NO EXISTE' }
    $f = Join-Path $Dir ('.__prueba_candado_' + (Get-Random) + '.tmp')
    try {
        $s = [IO.File]::Open($f, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
        $s.Close()
    } catch {
        $ex = $_.Exception
        if ($ex.InnerException) { $ex = $ex.InnerException }
        if ($ex -is [UnauthorizedAccessException]) { return 'DENEGADA' }
        return ('ERROR (' + $ex.Message + ')')
    }
    try { [IO.File]::Delete($f) } catch { Write-Host ('AVISO: no se pudo borrar ' + $f + ' ; borralo a mano.') }
    return 'PERMITIDA'
}

# Sin cambiar nada: segun la ACL del padre, puede la cuenta actual renombrar o borrar $Dir?
function Test-Sustituible([string]$Dir) {
    $padre = Split-Path -Parent $Dir
    if (-not $padre) { return 'no se pudo determinar (la raiz no tiene carpeta padre)' }
    try { $acl = Get-Acl -LiteralPath $padre } catch { return ('no se pudo determinar (no se pudo leer la ACL de ' + $padre + ')') }
    if (-not $acl.AreAccessRulesCanonical) { return 'no se pudo determinar (la ACL del padre no esta en orden canonico)' }
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    $sids = @($id.User.Value) + @($id.Groups | ForEach-Object { $_.Value })  # Groups excluye los de solo denegar
    $dueno = $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value
    $reglas = @($acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]) |
        Where-Object { -not ($_.PropagationFlags -band [Security.AccessControl.PropagationFlags]::InheritOnly) })
    $hayOwnerRights = @($reglas | Where-Object { $_.IdentityReference.Value -eq 'S-1-3-4' }).Count -gt 0
    if (($sids -contains $dueno) -and -not $hayOwnerRights) { return 'SI' }
    foreach ($r in $reglas) {
        $s = $r.IdentityReference.Value
        if (-not (($sids -contains $s) -or ($s -eq 'S-1-3-4' -and $sids -contains $dueno))) { continue }
        if (([int]$r.FileSystemRights -band 0x10000040) -eq 0) { continue }  # DeleteSubdirectoriesAndFiles o GenericAll
        if ($r.AccessControlType -eq 'Deny') { return 'NO' }
        return 'SI'
    }
    return 'NO'
}

function Get-Archivos([string]$Base) {
    foreach ($a in @(Get-ChildItem -LiteralPath $Base -Recurse -File -Force)) {
        $rel = $a.FullName.Substring($Base.Length).TrimStart('\')
        $dest = [IO.Path]::GetFullPath((Join-Path $Raiz $rel))
        $motivo = $null
        if ($rel.Contains('..')) { $motivo = 'la ruta contiene ".."' }
        elseif (-not $dest.StartsWith($Raiz + '\', $Ign)) { $motivo = 'apunta fuera de la raiz' }
        else {
            $rel = $dest.Substring($Raiz.Length + 1)
            $seg = $rel.Split('\')
            if ($Zonas -contains $seg[0]) { $motivo = 'cae dentro de una zona de escritura libre' }
            elseif ($seg -contains '.git') { $motivo = 'cae dentro de .git' }
            elseif ($rel -eq 'herramientas\candado.ps1') { $motivo = 'no se permite cambiar herramientas\candado.ps1' }
        }
        New-Object PSObject -Property @{ Rel = $rel; Fuente = $a.FullName; Destino = $dest; Motivo = $motivo }
    }
}

# Prepara la vista de un archivo: tipo, lineas agregadas/quitadas y lineas a mostrar (@(color, texto)).
function Get-Vista($a) {
    $lin = New-Object Collections.ArrayList
    $mas = 0; $menos = 0
    if (-not (Test-Path -LiteralPath $a.Destino)) {
        $tipo = 'NUEVO'
        $txt = @(Get-Content -LiteralPath $a.Fuente -Encoding UTF8)
        $mas = $txt.Count
        for ($i = 0; $i -lt [Math]::Min(40, $txt.Count); $i++) { [void]$lin.Add(@('Green', ('+ ' + $txt[$i]))) }
        if ($txt.Count -gt 40) { [void]$lin.Add(@('DarkGray', ('  ... y ' + ($txt.Count - 40) + ' lineas mas'))) }
    } elseif ($GitExe) {
        $tipo = 'CAMBIA'; $dentro = $false
        $salida = @(Invoke-Git @('--no-pager', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-index', '-U1', '--', $a.Destino, $a.Fuente))
        foreach ($l in $salida) {
            if ($l -match '^@@ -\d+(?:,\d+)? \+(\d+)') { $dentro = $true; [void]$lin.Add(@('Cyan', ('  ... cerca de la linea ' + $Matches[1]))); continue }
            if (-not $dentro) { continue }  # se omiten "diff --git", "index", "---" y "+++"
            if ($l.StartsWith('+')) { $mas++; [void]$lin.Add(@('Green', ('+ ' + $l.Substring(1)))) }
            elseif ($l.StartsWith('-')) { $menos++; [void]$lin.Add(@('Red', ('- ' + $l.Substring(1)))) }
            elseif ($l.StartsWith(' ')) { [void]$lin.Add(@('DarkGray', ('  ' + $l.Substring(1)))) }
        }
    } else {
        $tipo = 'CAMBIA'
        $viejo = @(Get-Content -LiteralPath $a.Destino -Encoding UTF8); $nuevo = @(Get-Content -LiteralPath $a.Fuente -Encoding UTF8)
        try { $difs = @(Compare-Object $viejo $nuevo) } catch { $difs = @() }
        $ultima = -10
        foreach ($d in $difs) {
            if ($d.SideIndicator -eq '=>') { $num = [Array]::IndexOf($nuevo, $d.InputObject) + 1 } else { $num = [Array]::IndexOf($viejo, $d.InputObject) + 1 }
            if ([Math]::Abs($num - $ultima) -gt 1) { [void]$lin.Add(@('Cyan', ('  ... cerca de la linea ' + $num))) }
            $ultima = $num
            if ($d.SideIndicator -eq '=>') { $mas++; [void]$lin.Add(@('Green', ('+ ' + $d.InputObject))) }
            else { $menos++; [void]$lin.Add(@('Red', ('- ' + $d.InputObject))) }
        }
    }
    New-Object PSObject -Property @{ Tipo = $tipo; Rel = $a.Rel; Mas = $mas; Menos = $menos; Lineas = $lin }
}

# Borra la copia de revision y, si queda vacia, tambien la carpeta _revision.
function Remove-Revision {
    if (Test-Path -LiteralPath $rev) { Remove-Item -LiteralPath $rev -Recurse -Force }
    $base = Join-Path $Raiz '_revision'
    if ((Test-Path -LiteralPath $base) -and @(Get-ChildItem -LiteralPath $base -Force).Count -eq 0) { Remove-Item -LiteralPath $base -Force }
}

# --- Elevacion y perfil ----------------------------------------------------
$elevado = Test-Elevado
$cmd = 'powershell -NoProfile -ExecutionPolicy Bypass -File "' + $PSCommandPath + '"'
foreach ($k in $PSBoundParameters.Keys) {
    $v = $PSBoundParameters[$k]
    if ($v -is [System.Management.Automation.SwitchParameter]) { $cmd += ' -' + $k } else { $cmd += ' -' + $k + ' "' + $v + '"' }
}
if ($Accion -ne 'Estado' -and -not $Simular -and -not $elevado) {
    Write-Host ('La accion ' + $Accion + ' exige un proceso elevado y este no lo esta. No se cambio nada.')
    Write-Host 'No abras antes una ventana de PowerShell ni de cmd: pulsa Win+R, pega el comando de abajo y lanzalo con Ctrl+Mayus+Enter (arranca como administrador).'
    Write-Host ('Comando: ' + $cmd)
    exit 2
}
if ($elevado -and -not $Simular) {
    if (@([Environment]::GetCommandLineArgs() | Where-Object { $_ -eq '-NoProfile' }).Count -eq 0) {
        Write-Host 'Proceso elevado sin -NoProfile: un perfil de PowerShell podria haber cargado codigo ajeno. No se cambio nada.'
        Write-Host ('Pulsa Win+R, pega exactamente esto y lanzalo con Ctrl+Mayus+Enter: ' + $cmd)
        exit 2
    }
}
if ($EsGit -and -not $GitExe) { Write-Host 'AVISO: git no esta en Program Files\Git\cmd; se trabaja sin git (sin registro en el historial).' }

# --- Cerrar ----------------------------------------------------------------
if ($Accion -eq 'Cerrar') {
    $enlaces = @()
    try {
        $enlaces += @(Find-Enlaces $Raiz)
        if (Test-Path -LiteralPath $SkillInstDir) { $enlaces += @(Find-Enlaces $SkillInstDir) }
    } catch {
        Write-Paso ('DETENIDO: no se pudo recorrer la carpeta para buscar enlaces (' + $_.Exception.Message + '). No se cambio nada.')
        exit 1
    }
    if ($enlaces.Count -gt 0) {
        Write-Paso 'DETENIDO: hay enlaces simbolicos o junctions; icacls /T podria seguirlos fuera de la carpeta. No se cambio nada.'
        foreach ($e in $enlaces) { Write-Paso ('  enlace: ' + $e) }
        exit 1
    }
    Lock-Carpeta $Raiz
    Invoke-Icacls @($Raiz, '/remove:g', '*S-1-5-11', '*S-1-5-32-545', '*S-1-1-0', '/Q')
    $elementos = @(Get-ChildItem -LiteralPath $Raiz -Force | ForEach-Object { $_.FullName })
    foreach ($z in $Zonas) {
        $rz = Join-Path $Raiz $z
        if (-not (Test-Path -LiteralPath $rz)) {
            if ($Simular) { Write-Host ('[simular] New-Item -ItemType Directory "' + $rz + '"') }
            else { New-Item -ItemType Directory -Path $rz | Out-Null }
            $elementos += $rz
        }
    }
    foreach ($e in $elementos) { Invoke-Icacls @($e, '/reset', '/T', '/C', '/Q') }
    foreach ($z in $Zonas) {
        $rz = Join-Path $Raiz $z
        Invoke-Icacls @($rz, '/grant', ($Usuario + ':(OI)(CI)(IO)M'), '/Q')
        Invoke-Icacls @($rz, '/grant', ($Usuario + ':(RX,WD,AD)'), '/Q')
    }
    if (Test-Path -LiteralPath $SkillInstDir) {
        Write-Paso ('AVISO: ' + $SkillInstDir + ' vive dentro de una carpeta donde el usuario SI puede escribir.')
        Write-Paso 'Ahi el candado solo impide editar el archivo en su sitio; un reemplazo de la carpeta lo detecta -Accion Estado.'
        Lock-Carpeta $SkillInstDir
    }
    Write-Paso 'Candado puesto. Abre una terminal NORMAL y ejecuta -Accion Estado para comprobarlo.'
    exit 0
}

# --- Abrir -----------------------------------------------------------------
if ($Accion -eq 'Abrir') {
    Invoke-Icacls @($Raiz, '/grant', ($Usuario + ':(OI)(CI)M'), '/Q')
    Write-Paso 'ATENCION: EL CANDADO ESTA ABIERTO. CUALQUIER PROCESO DE ESTA CUENTA PUEDE ESCRIBIR EN TODA LA CARPETA HASTA QUE SE VUELVA A EJECUTAR -Accion Cerrar.'
    exit 0
}

# --- Estado ----------------------------------------------------------------
if ($Accion -eq 'Estado') {
    $filas = New-Object Collections.ArrayList  # @(que se comprueba, resultado, $true si esta bien)
    $notas = New-Object Collections.ArrayList
    if ($elevado) { $t = 'SI' } else { $t = 'NO' }
    [void]$filas.Add(@('Proceso elevado', $t, (-not $elevado)))
    $aclRaiz = Get-Acl -LiteralPath $Raiz
    $duenoSid = $aclRaiz.GetOwner([Security.Principal.SecurityIdentifier]).Value
    $duenoOk = ($duenoSid -eq $SidAdmins)
    [void]$filas.Add(@('Propietario de la raiz', ($aclRaiz.Owner + ' (SID ' + $duenoSid + ')'), $duenoOk))
    $res = [ordered]@{}
    $res['(raiz)'] = Test-Escritura $Raiz
    $res['reglas'] = Test-Escritura (Join-Path $Raiz 'reglas')
    foreach ($z in $Zonas) { $res[$z] = Test-Escritura (Join-Path $Raiz $z) }
    foreach ($k in $res.Keys) {
        if ($Zonas -contains $k) { $esperado = 'PERMITIDA' } else { $esperado = 'DENEGADA' }
        [void]$filas.Add(@(('Escritura en ' + $k), $res[$k], ($res[$k] -eq $esperado)))
    }
    $zonasOk = $true
    foreach ($z in $Zonas) { if ($res[$z] -ne 'PERMITIDA') { $zonasOk = $false } }
    $padre = Split-Path -Parent $Raiz
    $sust = Test-Sustituible $Raiz
    if ($sust -eq 'SI') { $t = 'SI, se puede renombrar' } elseif ($sust -eq 'NO') { $t = 'NO se puede' } else { $t = $sust }
    [void]$filas.Add(@(('Sustitucion desde ' + $padre), $t, ($sust -eq 'NO')))
    if ($sust -eq 'SI') {
        [void]$notas.Add('LA CARPETA COMPLETA SE PUEDE RENOMBRAR Y SUSTITUIR desde ' + $padre + ': el candado impide editar en sitio, pero no un reemplazo. Para impedirlo, la carpeta debe vivir donde la cuenta normal no pueda borrar (por ejemplo, directamente en la unidad C:)')
    }
    $skillOk = $true
    if (-not (Test-Path -LiteralPath $SkillInst)) {
        $t = 'no instalado'
    } elseif (-not (Test-Path -LiteralPath $SkillFuente)) {
        $skillOk = $false; $t = 'DISTINTO de la fuente (no existe la fuente)'
    } elseif ((Get-FileHash -Algorithm SHA256 -LiteralPath $SkillInst).Hash -eq (Get-FileHash -Algorithm SHA256 -LiteralPath $SkillFuente).Hash) {
        $t = 'igual a la fuente'
    } else {
        $skillOk = $false; $t = 'DISTINTO de la fuente'
    }
    $skillTxt = $t
    [void]$filas.Add(@('Skill instalado', $t, $skillOk))
    [void]$filas.Add(@('Skill vigilada (ruta)', $SkillInst, $true))
    if ($EsGit -and $GitExe) {
        $lineas = @(Invoke-Git @('-c', ('safe.directory=' + ($Raiz -replace '\\', '/')), '-C', $Raiz, 'status', '--porcelain'))
        if ($LASTEXITCODE -ne 0) {
            [void]$filas.Add(@('git: cambios sin registrar fuera de zonas', 'no se pudo consultar', $false))
        } else {
            $n = 0
            foreach ($l in $lineas) {
                $p = $l.Substring(3)
                $i = $p.IndexOf(' -> ')
                if ($i -ge 0) { $p = $p.Substring($i + 4) }
                $p = $p.Trim('"')
                if ($Zonas -notcontains ($p.Split('/')[0])) { $n++ }
            }
            [void]$filas.Add(@('git: cambios sin registrar fuera de zonas', ([string]$n), ($n -eq 0)))
        }
        if ($duenoOk) {
            [void]$notas.Add('Pista: para leer el historial desde la cuenta normal sin el error de propiedad dudosa, ejecuta:')
            [void]$notas.Add('  git config --global --add safe.directory ' + ($Raiz -replace '\\', '/'))
        }
    }
    if ($elevado) { [void]$notas.Add('AVISO: este proceso esta elevado; la comprobacion solo significa algo desde una terminal NORMAL.') }

    $w1 = 16; $w2 = 9
    foreach ($f in $filas) { $w1 = [Math]::Max($w1, $f[0].Length); $w2 = [Math]::Max($w2, $f[1].Length) }
    Write-Host ''
    Write-Host ('ESTADO DEL CANDADO  ' + $Raiz)
    Write-Host ('Que se comprueba'.PadRight($w1) + ' | ' + 'Resultado'.PadRight($w2) + ' | Valoracion')
    Write-Host (('-' * $w1) + '-+-' + ('-' * $w2) + '-+-' + ('-' * 10))
    foreach ($f in $filas) {
        Write-Host ($f[0].PadRight($w1) + ' | ' + $f[1].PadRight($w2) + ' | ') -NoNewline
        if ($f[2]) { Write-Host 'BIEN' -ForegroundColor Green } else { Write-Host 'ATENCION' -ForegroundColor Yellow }
    }
    if ($notas.Count -gt 0) { Write-Host '' }
    foreach ($x in $notas) { Write-Host $x -ForegroundColor Yellow }

    $puesto = $false
    if ($duenoOk -and $res['(raiz)'] -eq 'DENEGADA' -and $res['reglas'] -eq 'DENEGADA' -and $zonasOk) {
        $puesto = $true; $ver = 'CANDADO PUESTO'; $color = 'Green'
    } elseif ($res['(raiz)'] -eq 'PERMITIDA' -or $res['reglas'] -eq 'PERMITIDA') {
        $ver = 'CANDADO ABIERTO'; $color = 'Red'
    } else {
        $det = @(foreach ($k in $res.Keys) { $k + '=' + $res[$k] }) + @('propietario=' + $duenoSid)
        $ver = 'ESTADO MIXTO (' + ($det -join ', ') + ')'; $color = 'Yellow'
    }
    Write-Host ''
    Write-Host ('  VEREDICTO: ' + $ver + '  ') -ForegroundColor Black -BackgroundColor $color
    # Este renglon y el del veredicto los lee el panel de BT: no cambiar su comienzo.
    if ($skillOk) { Write-Host ('Skill instalado: ' + $skillTxt) -ForegroundColor Green } else { Write-Host ('Skill instalado: ' + $skillTxt) -ForegroundColor Yellow }
    if ($puesto -and $skillOk -and $sust -eq 'NO') { exit 0 }
    exit 3
}

# --- Aplicar ---------------------------------------------------------------
if ($Accion -eq 'Aplicar') {
    if (-not $Origen) { Write-Host 'ERROR: falta -Origen.'; exit 1 }
    if (-not (Test-Path -LiteralPath $Origen -PathType Container)) { Write-Host ('ERROR: -Origen no existe o no es una carpeta: ' + $Origen); exit 1 }
    $org = [IO.Path]::GetFullPath((Resolve-Path -LiteralPath $Origen).ProviderPath).TrimEnd('\')
    $cur = [IO.Path]::GetFullPath((Join-Path $Raiz 'buzon\_curacion')).TrimEnd('\') + '\'
    if ((($org + '\').Length -le $cur.Length) -or -not ($org + '\').StartsWith($cur, $Ign)) {
        Write-Host ('RECHAZADO: -Origen debe estar dentro de ' + $cur + ' y es ' + $org)
        exit 1
    }
    $rev = Join-Path $Raiz ('_revision\' + (Get-Date -Format 'yyyyMMdd_HHmmss'))

    if ($Simular) {
        $arch = @(Get-Archivos $org)
    } else {
        foreach ($a in @(Get-ChildItem -LiteralPath $org -Recurse -File -Force)) {
            $d = Join-Path $rev $a.FullName.Substring($org.Length).TrimStart('\')
            [void][IO.Directory]::CreateDirectory((Split-Path -Parent $d))
            [IO.File]::Copy($a.FullName, $d, $true)
        }
        $arch = @(Get-Archivos $rev)
    }

    $malos = @($arch | Where-Object { $_.Motivo })
    if ($malos.Count -gt 0 -or $arch.Count -eq 0) {
        foreach ($m in $malos) { Write-Paso ('RECHAZADO: ' + $m.Rel + ' (' + $m.Motivo + ')') }
        if ($arch.Count -eq 0) { Write-Paso 'RECHAZADO: el origen no tiene archivos.' }
        if (-not $Simular) { Remove-Revision }
        Write-Paso 'No se aplico nada.'
        exit 1
    }
    $vistas = @(foreach ($a in $arch) { Get-Vista $a })
    $n = $vistas.Count

    # Archivos protegidos con cambios sin registrar ANTES de aplicar: no vienen de esta curacion.
    # Alguien los toco con el candado abierto. Se ensenan; no se registran ni se deshacen aqui.
    $ajenos = @()
    if ($EsGit -and $GitExe) {
        $crudo = @(Invoke-Git @('-c', ('safe.directory=' + ($Raiz -replace '\\', '/')), '-C', $Raiz, 'status', '--porcelain', '-z')) -join "`n"
        $esOrigen = $false
        foreach ($e in $crudo.Split([char]0)) {
            if (-not $e) { continue }
            if ($esOrigen) { $p = $e; $esOrigen = $false }
            else {
                if ($e.Length -lt 4) { continue }
                $p = $e.Substring(3)
                if ($e.Substring(0, 2) -match '[RC]') { $esOrigen = $true }
            }
            if (($Zonas -contains $p.Split('/')[0]) -or ($ajenos -contains $p)) { continue }
            $ajenos += $p
        }
    }

    # a. Cabecera
    Write-Host ''
    Write-Host 'CAMBIOS POR APLICAR' -ForegroundColor Cyan
    Write-Host ('Origen:   ' + (Split-Path -Leaf $org))
    Write-Host ('Archivos: ' + $n)
    # b. Tabla resumen
    $wR = 4
    foreach ($v in $vistas) { $wR = [Math]::Max($wR, $v.Rel.Length) }
    $sMas = 0; $sMenos = 0
    Write-Host ''
    Write-Host ('TIPO    ' + 'RUTA'.PadRight($wR) + '   AGREGA   QUITA')
    foreach ($v in $vistas) {
        $sMas += $v.Mas; $sMenos += $v.Menos
        Write-Host ($v.Tipo.PadRight(8) + $v.Rel.PadRight($wR) + ('+' + $v.Mas).PadLeft(9) + ('-' + $v.Menos).PadLeft(8))
    }
    Write-Host ('TOTAL   ' + ''.PadRight($wR) + ('+' + $sMas).PadLeft(9) + ('-' + $sMenos).PadLeft(8))
    # c. Una seccion por archivo
    $i = 0
    foreach ($v in $vistas) {
        $i++
        Write-Host ''
        Write-Host ('=' * 72)
        Write-Host ('[' + $i + ' de ' + $n + '] ' + $v.Rel + '  (' + $v.Tipo + ': +' + $v.Mas + ', -' + $v.Menos + ')') -ForegroundColor Cyan
        if ($v.Lineas.Count -eq 0) { Write-Host '  (sin diferencias de texto que mostrar)' -ForegroundColor DarkGray }
        foreach ($l in $v.Lineas) { Write-Host $l[1] -ForegroundColor $l[0] }
    }
    Write-Host ('=' * 72)
    if (-not $GitExe) { Write-Host 'AVISO: git no esta en Program Files\Git\cmd; diferencias con Compare-Object y sin registro.' -ForegroundColor Yellow }
    if ($ajenos.Count -gt 0) {
        Write-Host ''
        Write-Host ('  ATENCION: ' + $ajenos.Count + ' archivos protegidos cambiaron sin pasar por una curacion  ') -ForegroundColor Black -BackgroundColor Yellow
        foreach ($p in $ajenos) { Write-Host ('  ' + $p) -ForegroundColor Yellow }
        Write-Host 'Alguien los cambio con el candado abierto. Esta accion no los registra ni los deshace.' -ForegroundColor Yellow
        Write-Host 'Si no reconoces esos cambios, cancela y revisalos antes de aplicar.' -ForegroundColor Yellow
    }

    if (-not $Mensaje) { $Mensaje = 'Curacion ' + (Get-Date -Format 'yyyy-MM-dd') + ': ' + $n + ' archivos' }
    $registrar = $EsGit -and $GitExe
    if ($Simular) {
        Write-Host ''
        foreach ($a in $arch) {
            Write-Host ('[simular] copiar "' + (Join-Path $rev $a.Rel) + '" a "' + $a.Destino + '"')
            if ($a.Rel -eq $SkillRel) { Write-Host ('[simular] copiar tambien a "' + $SkillInst + '"') }
        }
        if ($registrar) {
            Write-Host ('[simular] git (saneado) add de los ' + $n + ' archivos de esta curacion')
            Write-Host ('[simular] git (saneado) -C "' + $Raiz + '" commit --no-verify -m "' + $Mensaje + '"')
        }
        Write-Host '[simular] No se copio ni se aplico nada.'
        exit 0
    }

    # d. Confirmacion
    Write-Host ''
    Write-Host ('Skill instalada que se actualizara con esta curacion (sale de bt.config.json): ' + $SkillInst)
    $resp = Read-Host ('Escribe APLICAR para aplicar estos ' + $n + ' archivos (cualquier otra respuesta cancela)')
    if ($resp -cne 'APLICAR') {
        Remove-Revision
        Write-Host 'Cancelado. No se aplico nada y se borro la copia de revision.'
        exit 4
    }

    $skillCopiado = $false
    foreach ($a in $arch) {
        [void][IO.Directory]::CreateDirectory((Split-Path -Parent $a.Destino))
        [IO.File]::Copy($a.Fuente, $a.Destino, $true)
        if ($a.Rel -eq $SkillRel) {
            [void][IO.Directory]::CreateDirectory($SkillInstDir)
            [IO.File]::Copy($a.Fuente, $SkillInst, $true)
            $skillCopiado = $true
        }
    }
    Remove-Revision
    $codigo = 0
    if ($registrar) {
        $sd = 'safe.directory=' + ($Raiz -replace '\\', '/')
        # Solo se registran los archivos de esta curacion: lo demas tiene que seguir viendose como pendiente.
        foreach ($r in @($arch | ForEach-Object { $_.Rel -replace '\\', '/' })) {
            Invoke-Git @('-C', $Raiz, 'add', '--', $r) | Out-Null
            if ($LASTEXITCODE -ne 0) { $codigo = 1 }
        }
        Invoke-Git @('-c', 'user.name=BT curacion', '-c', 'user.email=bt@localhost', '-C', $Raiz, 'commit', '--no-verify', '-m', $Mensaje) | Out-Null
        if ($LASTEXITCODE -ne 0) { $codigo = 1 }
    }

    # e. Resultado
    Write-Host ''
    Write-Host ('APLICADO: ' + $n + ' archivos.') -ForegroundColor Green
    if ($skillCopiado) { Write-Host ('Tambien se actualizo la copia instalada del skill: ' + $SkillInst) }
    if ($registrar) {
        if ($ajenos.Count -gt 0) { Write-Host ('Siguen sin registrar ' + $ajenos.Count + ' cambios que no eran de esta curacion (ver el aviso de arriba).') -ForegroundColor Yellow }
        if ($codigo -eq 0) {
            $ult = @(Invoke-Git @('-c', $sd, '-C', $Raiz, 'log', '-1', '--format=%h %s'))
            Write-Host ('Punto de control guardado: ' + ($ult -join ' ')) -ForegroundColor Green
        } else {
            Write-Host 'AVISO: git fallo; los archivos SI se aplicaron pero no quedaron registrados.' -ForegroundColor Yellow
        }
    }
    Write-Host 'Puedes cerrar esta ventana.'
    exit $codigo
}
