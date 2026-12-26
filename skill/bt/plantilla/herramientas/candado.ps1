<#
.SYNOPSIS
  Candado de tu base BT: la deja en solo lectura para los programas normales. Solo tu, como administrador, aplicas cambios.

.DESCRIPTION
  COMO SE CORRE
    1. Pulsa Win+R (la tecla de Windows y la R).
    2. Pega la orden completa que toque, de las de abajo. Donde dice C:\MiBase pon la carpeta de tu base; deja las comillas.
    3. Pulsa Ctrl+Mayus+Enter, no solo Enter: asi arranca como administrador. Windows pregunta si lo permites.
    4. Lee lo que sale. Aplicar te ensena cada cambio y no toca nada hasta que escribas APLICAR.
  No abras antes una ventana de PowerShell ni de cmd: al abrirse pueden correr programas de tu cuenta, y serian administradores.

  Cerrar: pone el candado.
    powershell -NoProfile -ExecutionPolicy Bypass -File "C:\MiBase\herramientas\candado.ps1" -Accion Cerrar

  Abrir: lo quita. Tu base y tu skill instalada se dejan cambiar hasta que vuelvas a Cerrar.
    powershell -NoProfile -ExecutionPolicy Bypass -File "C:\MiBase\herramientas\candado.ps1" -Accion Abrir

  Aplicar: con el candado puesto, revisa y aplica los cambios que ya aprobaste. -Origen es la carpeta donde quedaron.
    powershell -NoProfile -ExecutionPolicy Bypass -File "C:\MiBase\herramientas\candado.ps1" -Accion Aplicar -Origen "C:\MiBase\buzon\_curacion\2026-01-15"

  Estado: dice si el candado esta puesto. Esta va sin administrador, en una ventana normal de PowerShell.
    powershell -NoProfile -ExecutionPolicy Bypass -File "C:\MiBase\herramientas\candado.ps1" -Accion Estado

  Con -Simular al final, Cerrar, Abrir y Aplicar solo dicen lo que harian, sin cambiar nada; tampoco piden administrador.

.NOTES
  COMO FUNCIONA (lo tecnico)
  - Cerrar deja como propietario al grupo Administradores y da a tu cuenta solo lectura en toda la base, salvo en las zonas
    de escritura libre: buzon, metricas y registro. Un programa sin permisos de administrador no puede cambiar ni el resto ni los permisos.
  - Cerrar, Abrir y Aplicar se niegan a correr como administrador si PowerShell no se abrio con -NoProfile.
  - Estado revisa tambien si la carpeta se puede sustituir desde la que la contiene, y si la skill instalada es igual a la de
    la base. Sale con codigo 0 si todo esta bien, y con 3 en otro caso.
  - Aplicar acepta ademas -Mensaje "<texto>", lo que queda en el historial de git.
  - Lo que se escribe es lo que se leyo aqui: cada archivo se lee una sola vez, y las diferencias que dibuja git se comprueban
    renglon por renglon contra esa lectura. Rechaza lo que no se puede ensenar completo: enlaces, nombres raros, archivos que
    no son texto UTF-8 o que traen caracteres que no se ven o se confunden con otros, muchos renglones vacios seguidos y mas
    renglones de los que caben en la ventana. Si algo falla al escribir, todo vuelve a como estaba, y si no se pudo, lo dice.
  - De biblioteca\ solo acepta LEEME.md y skills con la forma debida, sin nada que corra al cargarlas.

  LIMITES (lo que el candado NO cubre):
  - Un programa que ya tenga permisos de administrador puede cambiarlo todo.
  - Si la carpeta vive donde la cuenta normal puede borrar, se puede renombrar y sustituir entera.
  - La copia instalada de la skill solo se vigila: un reemplazo se detecta con Estado, no se impide.
  - Entre la busqueda de enlaces y el cambio de permisos de Cerrar alguien podria crear uno.
  - Las zonas libres (buzon, metricas, registro) siguen siendo escribibles por diseno.
#>
[CmdletBinding(PositionalBinding = $false)]
param(
    [string]$Accion,
    [string]$Origen,
    [string]$Mensaje,
    [switch]$Simular,
    [string]$Raiz,
    [string]$Usuario,
    [Parameter(ValueFromRemainingArguments = $true)]$Sobra
)

# Toda salida pasa por aqui: la ventana que abre Win+R se cierra sola al terminar, y no dejaria leer el final.
function Salir([int]$Codigo) {
    if ($Accion -ne 'Estado' -and -not $Simular -and -not [Console]::IsInputRedirected) {
        [Console]::WriteLine(); [Console]::WriteLine('Enter para cerrar')
        [void][Console]::ReadLine()
    }
    exit $Codigo
}
trap {  # sin Write-Host: quiza no se pudo cargar su modulo
    [Console]::ForegroundColor = 'Red'
    [Console]::WriteLine('ERROR inesperado en el renglon ' + $_.InvocationInfo.ScriptLineNumber + ' del candado: ' + $_.Exception.GetBaseException().Message)
    [Console]::ResetColor()
    Salir 1
}
# No se declara cuales son validas: PowerShell rechazaria la orden mal escrita antes de llegar a Salir, y la ventana se cerraria sola.
if ($Sobra -or @('Estado', 'Cerrar', 'Abrir', 'Aplicar') -notcontains $Accion) {
    if ($Sobra) { [Console]::WriteLine('ERROR: esto sobra o esta mal escrito: ' + ($Sobra -join ' ') + '. Una ruta con espacios va entre comillas. No se hizo nada.') }
    else { [Console]::WriteLine('ERROR: -Accion debe ser Estado, Cerrar, Abrir o Aplicar, y dice "' + $Accion + '". No se hizo nada.') }
    Salir 1
}

# Sin carga automatica de modulos: un modulo plantado en la carpeta del usuario podria
# sustituir Write-Host, Read-Host, etc. Se cargan los integrados por ruta completa.
$PSModuleAutoLoadingPreference = 'None'
foreach ($m in @('Microsoft.PowerShell.Utility', 'Microsoft.PowerShell.Management', 'Microsoft.PowerShell.Security')) {
    try { Import-Module -Name ($PSHOME + '\Modules\' + $m + '\' + $m + '.psd1') -ErrorAction Stop }
    catch { [Console]::WriteLine('ERROR: no se pudo cargar el modulo integrado ' + $m + '. No se hizo nada.'); Salir 1 }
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
$Casa = [Environment]::GetFolderPath('UserProfile')
# El slug (nombre corto de la skill) que trae un bt.config.json, el archivo que escribe setup.mjs; $null si no es valido.
# setup.mjs pide un texto en un campo escrito asi, slug; PowerShell aceptaria tambien Slug, o una lista.
function Get-Slug([string]$Json) {
    try { $o = ConvertFrom-Json -InputObject $Json.TrimStart([char]0xFEFF) } catch { return $null }
    $s = ($o.PSObject.Properties | Where-Object { $_.Name -ceq 'slug' }).Value
    if ($s -isnot [string] -or $s.Length -gt 40 -or $s -ceq 'bt' -or $s -cnotmatch '\A[a-z0-9]+(-[a-z0-9]+)*\z') { return $null }
    return $s
}
$Slug = $null
$ArchivoConfig = Join-Path $Raiz 'bt.config.json'
if (Test-Path -LiteralPath $ArchivoConfig -PathType Leaf) { $Slug = Get-Slug ([IO.File]::ReadAllText($ArchivoConfig)) }
if (-not $Slug -and $Accion -ne 'Abrir') {  # Abrir si corre: es lo que hace falta para componer el archivo
    [Console]::WriteLine('ERROR: no hay un slug valido en bt.config.json dentro de ' + $Raiz + '. No se hizo nada.')
    [Console]::WriteLine('Ese archivo debe llevar "slug": "<nombre>", con el nombre de la carpeta de tu skill: minusculas, numeros y guiones, hasta 40, y no "bt".')
    [Console]::WriteLine('Para componerlo, usa -Accion Abrir, corrigelo y vuelve a cerrar.')
    Salir 1
}
$SkillInstDir = $null; $SkillInst = $null  # sin slug serian la carpeta de todas las skills
if ($Slug) {
    $SkillInstDir = Join-Path $Casa ('.claude\skills\' + $Slug)
    $SkillInst = Join-Path $SkillInstDir 'SKILL.md'
}
$SkillRel = 'skill\' + $Slug + '\SKILL.md'
$SkillFuente = Join-Path $Raiz $SkillRel
$EsGit = Test-Path -LiteralPath (Join-Path $Raiz '.git')
$Ign = [StringComparison]::OrdinalIgnoreCase
$SidAdmins = 'S-1-5-32-544'
$TopeRenglones = 2500  # los que ocupa en la ventana, que casi siempre guarda 3000 o mas: con mas, lo primero ya no se podria leer
$TopeBytes = 262144
$Ancho = 80
try {
    $v = $Host.UI.RawUI
    if ($v.BufferSize.Width -ge 40) { $Ancho = $v.BufferSize.Width }
    # Si son iguales, la ventana no dice cuantos guarda: asi es Windows Terminal.
    if ($v.BufferSize.Height -gt $v.WindowSize.Height) { $TopeRenglones = [Math]::Min($TopeRenglones, $v.BufferSize.Height) }
} catch { }

# Ejecutables externos solo por ruta absoluta; nunca por PATH.
$Icacls = Join-Path ([Environment]::SystemDirectory) 'icacls.exe'
$Fsutil = Join-Path ([Environment]::SystemDirectory) 'fsutil.exe'
$GitExe = $null
foreach ($pf in @([Environment]::GetFolderPath('ProgramFiles'), [Environment]::GetFolderPath('ProgramFilesX86'))) {
    if (-not $GitExe -and $pf -and (Test-Path -LiteralPath (Join-Path $pf 'Git\cmd\git.exe') -PathType Leaf)) {
        $GitExe = Join-Path $pf 'Git\cmd\git.exe'
    }
}
$GitOpc = @('-c', 'core.hooksPath=NUL', '-c', 'core.fsmonitor=false', '-c', 'commit.gpgsign=false', '-c', 'diff.external=',
    '-c', 'core.attributesFile=NUL')  # si no, un archivo de la cuenta podria decirle que no ensene las diferencias
$GitRaiz = @('-c', ('safe.directory=' + ($Raiz -replace '\\', '/')), '-C', $Raiz)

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
        Salir 1
    }
}

# git con entorno saneado: sin configuracion global ni de sistema, sin hooks, sin programas externos.
# Durante la llamada se quitan TODAS las variables GIT_* (incluye GIT_EXEC_PATH, GIT_DIR, GIT_WORK_TREE,
# GIT_INDEX_FILE, GIT_EXTERNAL_DIFF, GIT_PAGER, GIT_EDITOR, GIT_SSH*, GIT_ASKPASS, GIT_TEMPLATE_DIR,
# GIT_CONFIG_COUNT/KEY_*/VALUE_*, GIT_CONFIG_PARAMETERS, GIT_COMMON_DIR) y PAGER y EDITOR; luego se restauran.
# GIT_CEILING_DIRECTORIES: al correr desde System32, git no busca un repositorio en C:\, donde cualquiera puede crear carpetas.
function Invoke-Git([string[]]$Argumentos) {
    $nombres = @('PAGER', 'EDITOR', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_CEILING_DIRECTORIES')
    foreach ($n in @([Environment]::GetEnvironmentVariables().Keys)) { if ($n -like 'GIT_*') { $nombres += $n } }
    $guardado = @{}
    foreach ($n in $nombres) {
        if ($guardado.ContainsKey($n)) { continue }
        $guardado[$n] = [Environment]::GetEnvironmentVariable($n); [Environment]::SetEnvironmentVariable($n, $null)
    }
    [Environment]::SetEnvironmentVariable('GIT_CONFIG_GLOBAL', 'NUL')
    [Environment]::SetEnvironmentVariable('GIT_CONFIG_NOSYSTEM', '1')
    [Environment]::SetEnvironmentVariable('GIT_CEILING_DIRECTORIES', (Split-Path -Parent ([Environment]::SystemDirectory)))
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

# Por que un archivo no se puede ensenar tal cual en la ventana; $null si se ve todo lo que trae.
function Get-Oculto([byte[]]$Bytes) {
    if ($Bytes.Length -gt $TopeBytes) { return ('pesa mas de ' + ($TopeBytes / 1024) + ' KB') }
    $ini = 0
    if ($Bytes.Length -ge 3 -and $Bytes[0] -eq 0xEF -and $Bytes[1] -eq 0xBB -and $Bytes[2] -eq 0xBF) { $ini = 3 }
    try { $t = (New-Object Text.UTF8Encoding($false, $true)).GetString($Bytes, $ini, $Bytes.Length - $ini) }
    catch { return 'no es texto UTF-8' }
    # Dentro de un emoji compuesto, U+FE0F y U+200D si valen.
    $emoji = '(?:[\uD83C-\uD83E][\uDC00-\uDFFF]|[\u00A9\u00AE\u203C\u2049\u2122\u2139\u2190-\u2BFF\u3030\u303D\u3297\u3299])'
    $t = [regex]::Replace($t, '[0-9#*]\uFE0F\u20E3', ' ')
    $t = [regex]::Replace($t, '(?<=' + $emoji + ')\uFE0F|(?<=' + $emoji + '\uFE0F?)\u200D(?=' + $emoji + ')', '')
    $m = [regex]::Match($t, ('\r(?!\n)|[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}\u00AD\u061C\u2060-\u206F\u034F\u115F\u1160\u17B4\u17B5\u180B-\u180F\u2800\u3164\uFE00-\uFE0F\uFFA0-[\t\r\n]]' +
        '|[\uD800-\uD83B\uD83F-\uDBFF]' +  # de los caracteres que ocupan un par, solo valen los emojis
        # De lo que se dibuja encima solo valen los acentos, y uno o dos sobre una letra. Y las letras, signos y numeros de otro
        # alfabeto se ven igual y dicen otra cosa (una griega suelta vale); U+01C0 a U+01C3 parecen signos.
        '|(?<!\p{L}\p{M}?)\p{M}|(?![\u0300-\u0333\u0339-\u036F])\p{M}|(?!\p{L})[\u02B0-\u02FF\u0370-\u0390\u03CA-\u1DFF]' +
        '|(?!(?<![\p{L}\p{M}])[\u0391-\u03C9](?![\p{L}\p{M}]))[^\P{L}A-Za-z\u00AA\u00B5\u00BA\u00C0-\u01BF\u01C4-\u024F\u1E00-\u1EFF\u2139]'))
    if (-not $m.Success) {
        $m = [regex]::Match($t, '(?m)^(?:[ \t\r]*\n){31}')
        if (-not $m.Success) { return $null }
        return 'trae mas de 30 renglones vacios seguidos, que esconden lo que sigue, desde el renglon ' + $t.Substring(0, $m.Index).Split([char]10).Count
    }
    $sitio = $m.Index
    if ([char]::IsHighSurrogate($t, $sitio) -and ($sitio + 1) -lt $t.Length) { $cod = [char]::ConvertToUtf32($t, $sitio) } else { $cod = [int]$t[$sitio] }
    return ('trae un caracter que no se ve o se confunde con otro, U+' + $cod.ToString('X4') + ', en el renglon ' + $t.Substring(0, $sitio).Split([char]10).Count)
}

# Los bytes de un archivo; $null si no existe.
function Get-Bytes([string]$Ruta) {
    if (Test-Path -LiteralPath $Ruta -PathType Leaf) { return ,[IO.File]::ReadAllBytes($Ruta) }
    return $null
}

function Test-Iguales($Unos, $Otros) {
    return ($null -ne $Unos -and $null -ne $Otros -and [Convert]::ToBase64String($Unos) -ceq [Convert]::ToBase64String($Otros))
}

# Un enlace plantado en la base con el candado abierto, o donde se instala el skill, llevaria lo aprobado a otro lugar.
# Se mira de $Ruta hacia arriba, sin llegar a $Base. Un archivo con dos nombres tambien es un enlace.
function Test-Enlazada([string]$Ruta, [string]$Base) {
    for ($p = $Ruta; $p.Length -gt $Base.Length; $p = Split-Path -Parent $p) {
        try { $atributos = [IO.File]::GetAttributes($p) } catch { continue }  # todavia no existe
        if ($atributos -band [IO.FileAttributes]::ReparsePoint) { return $true }
    }
    if (-not (Test-Path -LiteralPath $Ruta -PathType Leaf)) { return $false }
    $nombres = @(& $Fsutil hardlink list $Ruta)
    return ($LASTEXITCODE -eq 0 -and $nombres.Count -gt 1)
}

# Lo que trae una skill que Claude Code corre o cambia con solo cargarla.
# Sus huecos se vuelven otra cosa: $500 se borra, y !$9`x` se vuelve una orden.
function Get-Orden([string]$Texto) {
    $m = [regex]::Match($Texto, '\$(ARGUMENTS|\d|\{)')
    if ($m.Success) { 'trae ' + $m.Value + ', que Claude Code cambia por otra cosa al cargarla, en el renglon ' + $Texto.Substring(0, $m.Index).Split([char]10).Count + '; un precio se escribe 500 pesos' }
    $m = [regex]::Match($Texto, '!`|(?:```|~~~)[ \t]*!')
    if ($m.Success) { 'trae una orden que se corre sola al cargar la skill, en el renglon ' + $Texto.Substring(0, $m.Index).Split([char]10).Count }
}

# Lo que hay que mirar con cuidado en la skill propia: los campos de su encabezado que no son name ni description, y sus ordenes.
# Un campo es todo renglon con la misma sangria que el primero, o con menos. El encabezado acaba donde Claude Code lo acaba: en los
# primeros tres guiones, aunque no empiecen renglon.
function Get-AvisosSkill([string]$Texto) {
    $m = [regex]::Match($Texto, '\A[\s\uFEFF]*---\s*\n(?s:(.*?))---')
    $sangria = -1
    foreach ($l in $m.Groups[1].Value.Split([char]10)) {
        $x = $l.Trim()
        if (-not $x -or $x[0] -eq '#') { continue }
        $s = $l.Length - $l.TrimStart().Length
        if ($sangria -lt 0) { $sangria = $s }
        if ($s -le $sangria -and $x -cnotmatch '\A(name|description):') { 'en su encabezado trae ' + $x.Split(':')[0] }
    }
    Get-Orden $Texto
}

# Por que un archivo de biblioteca\ no puede entrar; $null si tiene su forma. Claude Code carga esas skills en todos los hilos: con otro
# campo en el encabezado, o con una orden que se corre al cargarla, una skill haria cosas sin que nadie se las pida.
function Get-FallaSkill([string[]]$Seg, [byte[]]$Bytes) {
    if ($Seg[0] -cne 'biblioteca') { return 'la carpeta biblioteca se escribe en minusculas' }
    if ($Seg.Count -lt 3) {
        if ($Seg[1] -ceq 'LEEME.md') { return $null }
        return 'suelto en la biblioteca solo va LEEME.md, escrito asi'
    }
    if ($Seg[1] -cnotmatch '\A[a-z][a-z0-9-]{1,28}[a-z0-9]\z') {
        return 'la carpeta de una skill se nombra con 3 a 30 minusculas, numeros o guiones; empieza con letra y no acaba en guion'
    }
    if (($Seg[2..$Seg.Count] -join '\') -cnotmatch '\A(SKILL\.md|bt\.json|recursos\\[A-Za-z0-9._-]+)\z') {
        return 'en la carpeta de una skill solo van SKILL.md, bt.json y la carpeta recursos, sin otras carpetas dentro ni espacios en los nombres'
    }
    if ($Seg[2] -cne 'SKILL.md') { return $null }
    $t = $Utf8.GetString($Bytes)
    if ($t -cnotmatch ('\A---\r?\nname: ' + $Seg[1] + '\r?\ndescription: [^\W_](?:(?!:\s| #)[^\r\n])*[^\s:]\r?\n---(\r?\n|\z)')) {
        return 'sus primeros cuatro renglones deben ser ---, name: ' + $Seg[1] + ', description: con una sola frase, y ---; otra cosa ahi podria correr programas o dar permisos'
    }
    return @(Get-Orden $t)[0]
}

# Cada archivo se lee aqui una sola vez: esos bytes se revisan, se ensenan y se escriben.
function Get-Archivos([string]$Base) {
    $ya = New-Object 'Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    foreach ($a in @(Get-ChildItem -LiteralPath $Base -Recurse -File -Force)) {
        $rel = $a.FullName.Substring($Base.Length).TrimStart('\')
        $dest = [IO.Path]::GetFullPath((Join-Path $Raiz $rel))
        $motivo = $null; $bytes = $null
        if ($rel.Contains('..')) { $motivo = 'la ruta contiene ".."' }
        elseif (@($rel.Split('\') -match '\A(con|prn|aux|nul|com\d|lpt\d) *(\.|\z)').Count -gt 0) { $motivo = 'Windows no deja usar ese nombre: con, prn, aux, nul, com1 y lpt1 son suyos' }
        elseif (-not $dest.StartsWith($Raiz + '\', $Ign)) { $motivo = 'apunta fuera de la raiz' }
        elseif (-not $ya.Add($dest)) { $motivo = 'otro archivo de esta curacion cae en el mismo lugar' }  # como r.md y R.md
        else {
            $rel = $dest.Substring($Raiz.Length + 1)
            $seg = $rel.Split('\')
            if ($Zonas -contains $seg[0]) { $motivo = 'cae dentro de una zona de escritura libre' }
            elseif (@($seg | Where-Object { $_ -like '.git*' }).Count -gt 0) { $motivo = 'cambia como trabaja git' }
            elseif ($rel -eq 'herramientas\candado.ps1') { $motivo = 'no se permite cambiar herramientas\candado.ps1' }
            elseif ($rel -cnotmatch '\A[A-Za-z0-9_. -]+(\\[A-Za-z0-9_. -]+)*\z') { $motivo = 'su nombre trae algo mas que letras sin acento, numeros, espacios, puntos y guiones' }
            elseif (Test-Enlazada $dest $Raiz) { $motivo = 'en la base, su lugar es un enlace a otro lugar' }
            elseif (Test-Path -LiteralPath $dest -PathType Container) { $motivo = 'en la base ya hay una carpeta con ese nombre' }
            elseif ($a.Length -gt $TopeBytes) { $motivo = 'pesa mas de ' + ($TopeBytes / 1024) + ' KB' }
            else {
                $bytes = [IO.File]::ReadAllBytes($a.FullName); $motivo = Get-Oculto $bytes
                if (-not $motivo -and $seg[0] -eq 'biblioteca') { $motivo = Get-FallaSkill $seg $bytes }
                if (-not $motivo -and $rel -eq 'bt.config.json' -and (Get-Slug $Utf8.GetString($bytes)) -cne $Slug) {
                    $motivo = 'le cambia o le quita el slug, que hoy es ' + $Slug + '; para eso esta setup.mjs --renombrar'
                }
            }
        }
        New-Object PSObject -Property @{ Rel = $rel; Fuente = $a.FullName; Destino = $dest; Base = $Raiz; Motivo = $motivo; Bytes = $bytes; Tipo = ''; Mas = 0; Menos = 0; Lineas = $null; Nota = '' }
    }
}

# Los renglones de un archivo, sin su fin de renglon. Conserva la marca U+FEFF del principio, si la trae.
function Get-Renglones([byte[]]$Bytes) {
    $r = $Utf8.GetString($Bytes).Split([char]10)
    $n = $r.Count
    if ($r[$n - 1].Length -eq 0) { $n-- }
    for ($i = 0; $i -lt $n; $i++) { $r[$i].TrimEnd([char]13) }
}

# Lo que git dice que cambia, comprobado contra los renglones de los dos archivos; $null si algo no cuadra.
# Se compara letra por letra (CompareOrdinal, $l[0]): -ceq y StartsWith pasan por alto signos que no ocupan lugar.
function Get-Diferencias([string[]]$Viejo, [string[]]$Nuevo, [string]$RutaVieja, [string]$RutaNueva) {
    $lin = New-Object Collections.ArrayList
    $v = 0; $n = 0; $dentro = $false
    # -C: desde un repositorio cualquiera, sus reglas podrian cambiar lo que git ensena.
    foreach ($l in @(Invoke-Git @('-C', [Environment]::SystemDirectory, '--no-pager', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--text', '--no-index', '-U1', '--', $RutaVieja, $RutaNueva))) {
        if ($l -match '^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@') {
            $hv = [int]$Matches[1]; $hn = [int]$Matches[3]
            if ($Matches[2] -ne '0') { $hv-- }
            if ($Matches[4] -ne '0') { $hn-- }
            if (($hv - $v) -ne ($hn - $n) -or $hv -gt $Viejo.Count -or $hn -gt $Nuevo.Count) { return $null }
            while ($v -lt $hv) { if ([string]::CompareOrdinal($Viejo[$v], $Nuevo[$n]) -ne 0) { return $null }; $v++; $n++ }
            $dentro = $true
            [void]$lin.Add(@('Cyan', ('  ... cerca de la linea ' + ($hn + 1))))
            continue
        }
        if (-not $dentro) { continue }  # "diff --git", "index", "---" y "+++"
        if ($l.Length -eq 0) { return $null }
        if ($l[0] -eq '\') { [void]$lin.Add(@('DarkGray', '  (sin salto de renglon al final)')); continue }
        $x = $l.Substring(1)
        if ($l[0] -ne '+') { if ($v -ge $Viejo.Count -or [string]::CompareOrdinal($Viejo[$v], $x) -ne 0) { return $null }; $v++ }
        if ($l[0] -ne '-') { if ($n -ge $Nuevo.Count -or [string]::CompareOrdinal($Nuevo[$n], $x) -ne 0) { return $null }; $n++ }
        if ($l[0] -eq '+') { [void]$lin.Add(@('Green', ('+ ' + $x))) }
        elseif ($l[0] -eq '-') { [void]$lin.Add(@('Red', ('- ' + $x))) }
        else { [void]$lin.Add(@('DarkGray', ('  ' + $x))) }
    }
    if (($Viejo.Count - $v) -ne ($Nuevo.Count - $n)) { return $null }
    while ($v -lt $Viejo.Count) { if ([string]::CompareOrdinal($Viejo[$v], $Nuevo[$n]) -ne 0) { return $null }; $v++; $n++ }
    return ,$lin
}

# Sin git, o si lo que dijo no cuadra: completo, desde el primer renglon distinto hasta el ultimo.
function Get-Bloque([string[]]$Viejo, [string[]]$Nuevo) {
    $lin = New-Object Collections.ArrayList
    $a = 0; $fv = $Viejo.Count; $fn = $Nuevo.Count
    while ($a -lt $fv -and $a -lt $fn -and [string]::CompareOrdinal($Viejo[$a], $Nuevo[$a]) -eq 0) { $a++ }
    while ($fv -gt $a -and $fn -gt $a -and [string]::CompareOrdinal($Viejo[$fv - 1], $Nuevo[$fn - 1]) -eq 0) { $fv--; $fn-- }
    if ($Viejo.Count -gt 0 -and ($fv -gt $a -or $fn -gt $a)) { [void]$lin.Add(@('Cyan', ('  ... cerca de la linea ' + ($a + 1)))) }
    for ($i = $a; $i -lt $fv; $i++) { [void]$lin.Add(@('Red', ('- ' + $Viejo[$i]))) }
    for ($i = $a; $i -lt $fn; $i++) { [void]$lin.Add(@('Green', ('+ ' + $Nuevo[$i]))) }
    return ,$lin
}

# Con que acaban los renglones de un archivo: en la ventana no se nota.
function Get-Fin([byte[]]$Bytes) {
    $t = $Utf8.GetString($Bytes); $win = [regex]::Matches($t, '\r\n').Count
    if ($win -eq 0) { return 'LF' }
    if ($win -eq $t.Split([char]10).Count - 1) { return 'CRLF' }
    return 'LF y CRLF'
}

# Prepara la vista de un archivo: tipo, lineas agregadas y quitadas, y lineas a mostrar (@(color, texto)).
function Set-Vista($a) {
    $viejo = @(); $nuevo = @(Get-Renglones $a.Bytes); $vigente = Get-Bytes $a.Destino
    if ($null -eq $vigente) { $a.Tipo = 'NUEVO' }
    elseif (Test-Iguales $vigente $a.Bytes) { $a.Tipo = 'IGUAL'; $nuevo = @() }
    else {
        $a.Tipo = 'CAMBIA'; $viejo = @(Get-Renglones $vigente)
        if ($GitExe) { $a.Lineas = Get-Diferencias $viejo $nuevo $a.Destino $a.Fuente }
        $de = Get-Fin $vigente; $al = Get-Fin $a.Bytes
        if ($de -ne $al) { $a.Nota = '  (el fin de sus renglones cambia de ' + $de + ' a ' + $al + ': por eso salen renglones que se ven iguales)' }
    }
    if ($null -eq $a.Lineas) { $a.Lineas = Get-Bloque $viejo $nuevo }
    foreach ($l in $a.Lineas) { if ($l[0] -eq 'Green') { $a.Mas++ } elseif ($l[0] -eq 'Red') { $a.Menos++ } }
}

# Lo que mide un texto en la ventana: un tabulador llega a 8 lugares.
function Get-Largo([string]$Texto) { return $Texto.Length + 7 * ($Texto.Split([char]9).Count - 1) }

# Un hueco, dicho: cuanto mide y cuantos tabuladores trae, porque uno se ve igual que 8 espacios.
function Get-Hueco([string]$Hueco, [string]$Donde) {
    $largo = Get-Largo $Hueco; $tab = $Hueco.Split([char]9).Count - 1
    $t = '[' + $largo + ' espacio'
    if ($largo -ne 1) { $t += 's' }
    $t += $Donde
    if ($tab -gt 0) { $t += '; tabuladores: ' + $tab }
    return $t + ']'
}

# Un texto listo para la ventana: dice cual es cada caracter que no se ve (uno podria borrar o recolorear lo ya ensenado) o que
# parece un espacio, cuanto mide cada hueco largo y los espacios del final.
function Get-Visible([string]$Texto) {
    $t = [regex]::Replace($Texto, '[\p{Cc}\p{Cf}\p{Z}-[\t ]]', [Text.RegularExpressions.MatchEvaluator]{ param($m) '[U+' + ([int]$m.Value[0]).ToString('X4') + ']' })
    $corto = $t.TrimEnd([char[]]" `t")
    $fin = $t.Substring($corto.Length)
    if ($fin) { $fin = ' ' + (Get-Hueco $fin ' al final') }
    # Tres tabuladores ya pasan de 20 lugares.
    return [regex]::Replace($corto, '(?<=\S|^)\s{3,}(?=\S)', [Text.RegularExpressions.MatchEvaluator]{ param($m)
        if ((Get-Largo $m.Value) -gt 20) { ' ' + (Get-Hueco $m.Value) + ' ' } else { $m.Value } }) + $fin
}

# Cuantos renglones de la ventana ocupa: una letra ancha usa 2 lugares.
function Get-Alto([string]$Texto) {
    $largo = (Get-Largo $Texto) + [regex]::Matches($Texto, '[\u1100-\uFFFF]').Count
    return [Math]::Max(1, [Math]::Ceiling($largo / $Ancho))
}

# Un renglon mas en $vista, la lista de lo que se va a ensenar: @(color, texto, color de fondo).
function Add-Vista([string]$Texto, [string]$Color, [string]$Fondo) { [void]$vista.Add(@($Color, $Texto, $Fondo)) }

function Write-Vista {
    foreach ($l in $vista) {
        $c = @{}
        if ($l[0]) { $c.ForegroundColor = $l[0] }
        if ($l[2]) { $c.BackgroundColor = $l[2] }
        Write-Host $l[1] @c
    }
}

# Escribe todo o nada: si un archivo falla, los anteriores vuelven a como estaban.
# Devuelve $null, o por que no se pudo (Porque) y los que no volvieron (Cambiados).
function Write-Archivos($Lista) {
    $hechos = New-Object Collections.Stack
    try {
        foreach ($a in $Lista) {
            $nueva = $null  # la primera carpeta que no existia
            for ($p = Split-Path -Parent $a.Destino; -not (Test-Path -LiteralPath $p); $p = Split-Path -Parent $p) { $nueva = $p }
            $hechos.Push(@($a.Destino, (Get-Bytes $a.Destino), $nueva))
            [void][IO.Directory]::CreateDirectory((Split-Path -Parent $a.Destino))
            # Otra vez: mientras la persona leia, alguien pudo poner ahi un enlace.
            if (Test-Enlazada $a.Destino $a.Base) { throw ($a.Destino + ' ahora es un enlace a otro lugar') }
            [IO.File]::WriteAllBytes($a.Destino, $a.Bytes)
        }
        return $null
    } catch { $porque = $_.Exception.GetBaseException().Message }
    $cambiados = @()
    while ($hechos.Count -gt 0) {
        $ruta, $antes, $nueva = $hechos.Pop()
        try {
            if ($null -eq $antes) { if (Test-Path -LiteralPath $ruta -PathType Leaf) { [IO.File]::Delete($ruta) } }
            elseif (-not (Test-Iguales (Get-Bytes $ruta) $antes)) { [IO.File]::WriteAllBytes($ruta, $antes) }
            if ($nueva -and @(Get-ChildItem -LiteralPath $nueva -Recurse -File -Force).Count -eq 0) { [IO.Directory]::Delete($nueva, $true) }
        } catch { $cambiados += $ruta }
    }
    return New-Object PSObject -Property @{ Porque = $porque; Cambiados = $cambiados }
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
    Salir 2
}
if ($elevado -and -not $Simular) {
    if (@([Environment]::GetCommandLineArgs() | Where-Object { $_ -eq '-NoProfile' }).Count -eq 0) {
        Write-Host 'Proceso elevado sin -NoProfile: un perfil de PowerShell podria haber cargado codigo ajeno. No se cambio nada.'
        Write-Host ('Pulsa Win+R, pega exactamente esto y lanzalo con Ctrl+Mayus+Enter: ' + $cmd)
        Salir 2
    }
}
if ($EsGit -and -not $GitExe) { Write-Host 'AVISO: git no esta en Program Files\Git\cmd; se trabaja sin git (sin registro en el historial).' }

# --- Cerrar ----------------------------------------------------------------
if ($Accion -eq 'Cerrar') {
    $enlaces = @()
    # Si a la skill instalada se llega por un enlace (hay quien guarda su .claude en otra carpeta), no se cierra: Abrir no los sigue, y se quedaria cerrada.
    $haySkill = Test-Path -LiteralPath $SkillInstDir
    $enOtroLugar = $haySkill -and (Test-Enlazada $SkillInstDir $Casa)
    try {
        $enlaces += @(Find-Enlaces $Raiz)
        if ($haySkill -and -not $enOtroLugar) { $enlaces += @(Find-Enlaces $SkillInstDir) }
    } catch {
        Write-Paso ('DETENIDO: no se pudo recorrer la carpeta para buscar enlaces (' + $_.Exception.Message + '). No se cambio nada.')
        Salir 1
    }
    if ($enlaces.Count -gt 0) {
        Write-Paso 'DETENIDO: hay enlaces simbolicos o junctions; icacls /T podria seguirlos fuera de la carpeta. No se cambio nada.'
        foreach ($e in $enlaces) { Write-Paso ('  enlace: ' + $e) }
        Salir 1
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
    if ($enOtroLugar) { Write-Paso ('AVISO: la skill instalada no se cerro, porque a su carpeta se llega por un enlace: ' + $SkillInstDir) }
    elseif ($haySkill) {
        Write-Paso ('AVISO: ' + $SkillInstDir + ' vive dentro de una carpeta donde el usuario SI puede escribir.')
        Write-Paso 'Ahi el candado solo impide editar el archivo en su sitio; un reemplazo de la carpeta lo detecta -Accion Estado.'
        Lock-Carpeta $SkillInstDir
    }
    Write-Paso 'Candado puesto. Abre una terminal NORMAL y ejecuta -Accion Estado para comprobarlo.'
    Salir 0
}

# --- Abrir -----------------------------------------------------------------
if ($Accion -eq 'Abrir') {
    Invoke-Icacls @($Raiz, '/grant', ($Usuario + ':(OI)(CI)M'), '/Q')
    # Cerrar tambien bloqueo la copia instalada del skill. Vive donde cualquiera de la cuenta escribe: un enlace llevaria el permiso a otro lugar.
    $donde = 'EN TODA LA CARPETA'
    if (-not $Slug) { Write-Paso 'AVISO: no se pudo ubicar la skill instalada, porque bt.config.json no trae un slug valido; sigue como estaba.' }
    elseif (Test-Path -LiteralPath $SkillInstDir) {
        try {  # la base ya quedo abierta: pase lo que pase aqui, hay que llegar a decirlo
            if ((Test-Enlazada $SkillInstDir $Casa) -or @(Find-Enlaces $SkillInstDir).Count -gt 0) {
                Write-Paso ('AVISO: la skill instalada sigue como estaba, porque su ruta es un enlace o trae uno: ' + $SkillInstDir)
                Write-Paso ('Si ese enlace lo pusiste tu y la skill no se deja cambiar, abrela con Win+R y Ctrl+Mayus+Enter: ' + $Icacls + ' "' + $SkillInstDir + '" /grant "' + $Usuario + ':(OI)(CI)M"')
            } else {
                Invoke-Icacls @($SkillInstDir, '/grant', ($Usuario + ':(OI)(CI)M'), '/Q')
                $donde += ' Y EN LA SKILL INSTALADA (' + $SkillInstDir + ')'
            }
        } catch { Write-Paso ('AVISO: la skill instalada sigue como estaba, porque no se pudo revisar: ' + $_.Exception.GetBaseException().Message) }
    }
    Write-Paso ('ATENCION: EL CANDADO ESTA ABIERTO. CUALQUIER PROCESO DE ESTA CUENTA PUEDE ESCRIBIR ' + $donde + ' HASTA QUE SE VUELVA A EJECUTAR -Accion Cerrar.')
    Salir 0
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
        $lineas = @(Invoke-Git ($GitRaiz + @('status', '--porcelain')))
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
    if ($skillOk) { Write-Host ('Skill instalado: ' + $skillTxt) -ForegroundColor Green } else { Write-Host ('Skill instalado: ' + $skillTxt) -ForegroundColor Yellow }
    if ($puesto -and $skillOk -and $sust -eq 'NO') { Salir 0 }
    Salir 3
}

# --- Aplicar ---------------------------------------------------------------
if ($Accion -eq 'Aplicar') {
    if (-not $Origen) { Write-Host 'ERROR: falta -Origen.'; Salir 1 }
    if (-not (Test-Path -LiteralPath $Origen -PathType Container)) { Write-Host ('ERROR: -Origen no existe o no es una carpeta: ' + $Origen); Salir 1 }
    $org = [IO.Path]::GetFullPath((Resolve-Path -LiteralPath $Origen).ProviderPath).TrimEnd('\')
    $cur = [IO.Path]::GetFullPath((Join-Path $Raiz 'buzon\_curacion')).TrimEnd('\') + '\'
    if ((($org + '\').Length -le $cur.Length) -or -not ($org + '\').StartsWith($cur, $Ign)) {
        Write-Host ('RECHAZADO: -Origen debe estar dentro de ' + $cur + ' y es ' + $org)
        Salir 1
    }
    $enlaces = @(Find-Enlaces $org)
    if ($enlaces.Count -gt 0) {
        foreach ($e in $enlaces) { Write-Paso ('RECHAZADO: ' + (Get-Visible $e) + ' (es un enlace a otro lugar)') }
        Write-Paso 'No se aplico nada.'
        Salir 1
    }
    $arch = @(Get-Archivos $org)
    $n = $arch.Count
    $skill = @($arch | Where-Object { $_.Rel -eq $SkillRel -and -not $_.Motivo })  # se escribe tambien en su copia instalada
    if ($skill.Count -gt 0 -and (Test-Enlazada $SkillInst $Casa)) { $skill[0].Motivo = 'su copia instalada, ' + $SkillInst + ', es un enlace a otro lugar' }
    $malos = @($arch | Where-Object { $_.Motivo })
    if ($malos.Count -gt 0 -or $n -eq 0) {
        foreach ($m in $malos) { Write-Paso ('RECHAZADO: ' + (Get-Visible $m.Rel) + ' (' + $m.Motivo + ')') }
        if ($n -eq 0) { Write-Paso 'RECHAZADO: el origen no tiene archivos.' }
        Write-Paso 'No se aplico nada.'
        Salir 1
    }
    # Archivos protegidos con cambios sin registrar ANTES de aplicar: alguien los toco con el candado abierto. Los $pisados son de
    # esta curacion: se comparan como estan hoy y se registran con ella. Los $ajenos se ensenan; no se registran ni se deshacen aqui.
    $ajenos = @()
    if ($EsGit -and $GitExe) {
        $crudo = @(Invoke-Git ($GitRaiz + @('status', '--porcelain', '-z'))) -join "`n"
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
    $deAqui = @($arch | ForEach-Object { $_.Rel -replace '\\', '/' })
    $pisados = @($ajenos | Where-Object { $deAqui -contains $_ })
    $ajenos = @($ajenos | Where-Object { $deAqui -notcontains $_ })

    if (-not $Mensaje) { $Mensaje = 'Curacion ' + (Get-Date -Format 'yyyy-MM-dd') + ': ' + $n + ' archivos' }
    $Mensaje = [regex]::Replace($Mensaje, '["\\\p{C}]', ' ')  # con comillas, PowerShell 5.1 le pasaria a git mas argumentos
    $registrar = $EsGit -and $GitExe
    # Solo se registran los archivos de esta curacion: lo demas tiene que seguir viendose como pendiente.
    # Con :(icase), porque Windows no distingue mayusculas en los nombres y git si.
    $rutas = @('--') + @($deAqui | ForEach-Object { ':(icase)' + $_ })
    # Van todas en una orden, y Windows no acepta una de mas de 32 mil letras: eso se sabe antes de escribir, no despues.
    if ($registrar -and ($Mensaje + ($rutas -join '" "')).Length -gt 24000) {
        Write-Paso 'RECHAZADO: son demasiados archivos para registrarlos juntos en git. Hay que partirlo en varias carpetas.'
        Write-Paso 'No se aplico nada.'
        Salir 1
    }

    # La copia instalada del skill se ensena aparte solo si hoy no es igual a la de la base: perderia algo que no se vio.
    $lista = @($arch); $vistos = @($arch)
    if ($skill.Count -gt 0) {
        $copia = $skill[0].PSObject.Copy(); $copia.Rel = 'copia instalada del skill'; $copia.Destino = $SkillInst; $copia.Base = $Casa
        $lista += $copia
        if (-not (Test-Iguales (Get-Bytes $SkillInst) (Get-Bytes $skill[0].Destino))) { $vistos += $copia }
    }
    foreach ($a in $vistos) {
        Set-Vista $a
        foreach ($l in $a.Lineas) { $l[1] = $l[1].Substring(0, 2) + (Get-Visible $l[1].Substring(2)) }
    }

    # Todo lo que se va a ensenar se junta antes en $vista: se mide esa lista y se dibuja esa misma.
    $vista = New-Object Collections.ArrayList
    # a. Cabecera
    Add-Vista ''
    Add-Vista 'CAMBIOS POR APLICAR' 'Cyan'
    Add-Vista ('Origen:   ' + (Get-Visible (Split-Path -Leaf $org)))
    Add-Vista ('Archivos: ' + $n)
    # b. Tabla resumen
    $wR = 4
    foreach ($v in $vistos) { $wR = [Math]::Max($wR, $v.Rel.Length) }
    $sMas = 0; $sMenos = 0
    Add-Vista ''
    Add-Vista ('TIPO    ' + 'RUTA'.PadRight($wR) + '   AGREGA   QUITA')
    foreach ($v in $vistos) {
        $sMas += $v.Mas; $sMenos += $v.Menos
        Add-Vista ($v.Tipo.PadRight(8) + $v.Rel.PadRight($wR) + ('+' + $v.Mas).PadLeft(9) + ('-' + $v.Menos).PadLeft(8))
    }
    Add-Vista ('TOTAL   ' + ''.PadRight($wR) + ('+' + $sMas).PadLeft(9) + ('-' + $sMenos).PadLeft(8))
    # c. Una seccion por archivo
    $i = 0
    foreach ($v in $vistos) {
        $i++
        Add-Vista ''
        Add-Vista ('=' * 72)
        Add-Vista ('[' + $i + ' de ' + $vistos.Count + '] ' + $v.Rel + '  (' + $v.Tipo + ': +' + $v.Mas + ', -' + $v.Menos + ')') 'Cyan'
        if ($v.Tipo -eq 'IGUAL') { Add-Vista '  (ya es igual a lo vigente)' 'DarkGray' }
        elseif ($v.Lineas.Count -eq 0) { Add-Vista '  (archivo vacio)' 'DarkGray' }
        if ($v.Nota) { Add-Vista $v.Nota 'Yellow' }
        $vista.AddRange($v.Lineas)
    }
    Add-Vista ('=' * 72)
    # d. Avisos
    if (-not $GitExe) { Add-Vista 'AVISO: git no esta en Program Files\Git\cmd; cada cambio se ensena en un solo bloque y no queda registro.' 'Yellow' }
    if ($pisados.Count -gt 0) {
        Add-Vista ''
        Add-Vista ('  ATENCION: ' + $pisados.Count + ' archivos de esta curacion ya tenian cambios que nadie registro  ') 'Black' 'Yellow'
        foreach ($p in $pisados) { Add-Vista ('  ' + (Get-Visible $p)) 'Yellow' }
        Add-Vista 'Alguien los cambio con el candado abierto. Lo de arriba se comparo contra como estan hoy, y todo quedara registrado junto.' 'Yellow'
    }
    if ($ajenos.Count -gt 0) {
        Add-Vista ''
        Add-Vista ('  ATENCION: ' + $ajenos.Count + ' archivos protegidos cambiaron sin pasar por una curacion  ') 'Black' 'Yellow'
        foreach ($p in $ajenos) { Add-Vista ('  ' + (Get-Visible $p)) 'Yellow' }
        Add-Vista 'Alguien los cambio con el candado abierto. Esta accion no los registra ni los deshace.' 'Yellow'
        Add-Vista 'Si no reconoces esos cambios, cancela y revisalos antes de aplicar.' 'Yellow'
    }
    if ($skill.Count -gt 0 -and @($vistos | Where-Object { $_.Tipo -ne 'IGUAL' -and @($skill[0].Destino, $SkillInst) -contains $_.Destino }).Count -gt 0) {
        $avisos = @(Get-AvisosSkill $Utf8.GetString($skill[0].Bytes))
        if ($avisos.Count -gt 0) {
            Add-Vista ''
            Add-Vista '  ATENCION: tu skill trae algo que puede correr programas o dar permisos solo con cargarla  ' 'Black' 'Yellow'
            foreach ($x in $avisos) { Add-Vista ('  ' + (Get-Visible $x)) 'Yellow' }
            Add-Vista 'Si no lo pediste, cancela.' 'Yellow'
        }
    }
    if ($lista.Count -gt $n) { Add-Vista ('Skill instalada que se actualizara con esta curacion (sale de bt.config.json): ' + $SkillInst) }

    # Lo que cambia y no se puede ensenar no se aplica: APLICAR vale por lo que se leyo aqui.
    $alto = 20  # la pregunta y lo que sale despues
    foreach ($l in $vista) { $alto += Get-Alto $l[1] }
    $mudos = @($vistos | Where-Object { $_.Tipo -eq 'CAMBIA' -and ($_.Mas + $_.Menos) -eq 0 })
    if ($mudos.Count -gt 0 -or $alto -gt $TopeRenglones) {
        foreach ($m in $mudos) { Write-Paso ('RECHAZADO: ' + $m.Rel + ' (cambia, pero no se pudo ensenar en que)') }
        if ($alto -gt $TopeRenglones) { Write-Paso ('RECHAZADO: ocupa ' + $alto + ' renglones y no cabe en la ventana. Hay que partirlo en varias carpetas.') }
        Write-Paso 'No se aplico nada.'
        Salir 1
    }

    Write-Vista

    if ($Simular) {
        Write-Host ''
        foreach ($a in $lista) { Write-Host ('[simular] escribir "' + $a.Destino + '"') }
        if ($registrar) { Write-Host ('[simular] git (saneado) -C "' + $Raiz + '" commit de los ' + $n + ' archivos de esta curacion: "' + $Mensaje + '"') }
        Write-Host '[simular] No se escribio ni se aplico nada.'
        Salir 0
    }

    # e. Confirmacion. Hay ventanas que guardan menos renglones y no lo dicen: que falte el titulo es la senal.
    Write-Host ''
    Write-Host 'Lee desde arriba. Si al subir no alcanzas a ver el titulo CAMBIOS POR APLICAR, cancela: algo no se pudo ensenar.'
    $resp = Read-Host ('Escribe APLICAR para aplicar estos ' + $n + ' archivos (cualquier otra respuesta cancela)')
    if ($resp -cne 'APLICAR') {
        Write-Host 'Cancelado. No se aplico nada.'
        Salir 4
    }
    $fallo = Write-Archivos $lista
    if ($fallo) {
        Write-Host ('NO SE APLICO: ' + $fallo.Porque) -ForegroundColor Red
        if ($fallo.Cambiados.Count -eq 0) { Write-Host 'Todo volvio a como estaba.' }
        else {
            Write-Host 'Estos se quedaron con lo nuevo; no se pudieron regresar:' -ForegroundColor Red
            foreach ($r in $fallo.Cambiados) { Write-Host ('  ' + $r) -ForegroundColor Red }
        }
        Write-Host 'Si alguno esta abierto en otro programa, cierralo; si esta oculto o es de solo lectura, quitale esa marca. Luego intentalo otra vez.'
        Salir 1
    }
    $codigo = 0; $registrado = $false
    if ($registrar) { try {  # ya se escribio: pase lo que pase con git, hay que llegar a decirlo
        Invoke-Git ($GitRaiz + @('add') + $rutas) | Out-Null
        if ($LASTEXITCODE -ne 0) { $codigo = 1 }
        Invoke-Git ($GitRaiz + @('diff', '--cached', '--quiet') + $rutas) | Out-Null
        if ($LASTEXITCODE -ne 0) {
            Invoke-Git ($GitRaiz + @('-c', 'user.name=BT curacion', '-c', 'user.email=bt@localhost', 'commit', '--no-verify', '-m', $Mensaje) + $rutas) | Out-Null
            if ($LASTEXITCODE -ne 0) { $codigo = 1 } else { $registrado = $true; $ult = @(Invoke-Git ($GitRaiz + @('log', '-1', '--format=%h %s'))) }
        }
    } catch { $codigo = 1; Write-Host $_.Exception.GetBaseException().Message -ForegroundColor Red } }

    # f. Resultado
    Write-Host ''
    Write-Host ('APLICADO: ' + $n + ' archivos.') -ForegroundColor Green
    if ($registrar) {
        if ($ajenos.Count -gt 0) { Write-Host ('Siguen sin registrar ' + $ajenos.Count + ' cambios que no eran de esta curacion (ver el aviso de arriba).') -ForegroundColor Yellow }
        if ($codigo -eq 0 -and -not $registrado) { Write-Host 'No habia nada nuevo que registrar.' -ForegroundColor Green }
        elseif ($codigo -eq 0) { Write-Host ('Punto de control guardado: ' + ($ult -join ' ')) -ForegroundColor Green }
        else {
            Write-Host 'AVISO: git fallo; los archivos SI se aplicaron pero no quedaron registrados.' -ForegroundColor Yellow
        }
    }
    Salir $codigo
}
