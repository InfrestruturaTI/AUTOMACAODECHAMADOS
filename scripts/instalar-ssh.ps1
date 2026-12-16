# ---------------------------------------------------------------------------
# Acesso SSH a esta maquina. EXECUTAR COMO ADMINISTRADOR.
#
# O que isto faz, e porque:
#
#   - Instala o servidor OpenSSH da Microsoft (nao vem ligado no Windows 10).
#   - Aceita SO chave publica. Senha fica DESLIGADA: esta maquina tem a sessao
#     de WhatsApp da empresa e um .env com credenciais vivas (Supabase, Groq,
#     senhas de painel) - uma senha adivinhavel aqui vale todas elas.
#   - Limita a porta 22 ao Tailscale e a LAN. NADA e exposto a internet: o
#     Tailscale ja da acesso de qualquer lugar sem abrir porta no roteador,
#     que e o unico jeito seguro de fazer isto sem um bastiao.
#
# E idempotente - pode correr de novo sem estragar nada.
# ---------------------------------------------------------------------------
$ErrorActionPreference = 'Stop'

$CHAVE_PUBLICA = 'C:\Users\User\.ssh\meupc_ed25519.pub'
# Faixa oficial do Tailscale (CGNAT). Cobre qualquer dispositivo da tailnet.
$REDE_TAILSCALE = '100.64.0.0/10'
$REDE_LOCAL = '192.168.15.0/24'

function Passo($texto) { Write-Host "`n==> $texto" -ForegroundColor Cyan }

if (-not (New-Object Security.Principal.WindowsPrincipal(
      [Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole(
      [Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw 'Precisa de ser executado como Administrador.'
}
if (-not (Test-Path $CHAVE_PUBLICA)) {
  throw "Chave publica nao encontrada em $CHAVE_PUBLICA"
}

Passo 'Instalando o servidor OpenSSH'
$cap = Get-WindowsCapability -Online -Name 'OpenSSH.Server*'
if ($cap.State -eq 'Installed') {
  Write-Host '   ja estava instalado'
} else {
  Add-WindowsCapability -Online -Name $cap.Name | Out-Null
  Write-Host '   instalado'
}

Passo 'Ligando o servico e pondo a arrancar com a maquina'
Set-Service -Name sshd -StartupType Automatic
Start-Service sshd
# O agente guarda chaves do lado de QUEM se liga; aqui fica parado de proposito.
Set-Service -Name ssh-agent -StartupType Manual

Passo 'Autorizando a chave'
# Conta de administrador no Windows NAO usa ~/.ssh/authorized_keys. O sshd da
# Microsoft le este ficheiro unico, e RECUSA-O se alguem alem de
# Administrators/SYSTEM tiver acesso - e a causa classica de "aceita a chave
# mas pede senha na mesma", sem erro nenhum visivel.
$autorizadas = Join-Path $env:ProgramData 'ssh\administrators_authorized_keys'
$chave = (Get-Content $CHAVE_PUBLICA -Raw).Trim()

$existentes = if (Test-Path $autorizadas) { Get-Content $autorizadas } else { @() }
if ($existentes -contains $chave) {
  Write-Host '   chave ja estava autorizada'
} else {
  # UTF8 sem BOM: o sshd nao reconhece a linha se o ficheiro comecar com BOM.
  [IO.File]::WriteAllLines($autorizadas, @($existentes | Where-Object { $_ }) + $chave,
    (New-Object Text.UTF8Encoding $false))
  Write-Host '   chave adicionada'
}

# Permissoes por SID, e nao por nome.
#
# O `icacls ... /grant Administrators:F` que estava aqui rebentava nesta
# maquina: o Windows e pt-BR e o grupo chama-se "Administradores". Pior, o
# erro vinha de um executavel externo com a saida redirecionada, o que em
# PowerShell 5.1 vira excecao terminante - o script morria neste ponto sem
# deixar nada util no log. SID bem conhecido nao tem idioma.
$ADMINISTRADORES = New-Object Security.Principal.SecurityIdentifier 'S-1-5-32-544'
$SISTEMA = New-Object Security.Principal.SecurityIdentifier 'S-1-5-18'

$acl = Get-Acl $autorizadas
$acl.SetAccessRuleProtection($true, $false)   # corta a heranca
foreach ($regra in @($acl.Access)) { $acl.RemoveAccessRule($regra) | Out-Null }
foreach ($sid in @($ADMINISTRADORES, $SISTEMA)) {
  $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule(
    $sid, 'FullControl', 'None', 'None', 'Allow')))
}
$acl.SetOwner($ADMINISTRADORES)
Set-Acl -Path $autorizadas -AclObject $acl
Write-Host '   permissoes ajustadas'

Passo 'Exigindo chave e desligando senha'
$conf = Join-Path $env:ProgramData 'ssh\sshd_config'
$backup = "$conf.bak"
if (-not (Test-Path $backup)) { Copy-Item $conf $backup }

$linhas = Get-Content $conf

# Troca a diretiva ONDE ELA ESTIVER (comentada ou nao). Acrescentar no fim nao
# serviria: o sshd obedece a PRIMEIRA ocorrencia de cada diretiva, entao uma
# linha nova no fim ficaria sem efeito por baixo da que ja la estava.
function Definir($texto, $nome, $valor) {
  $padrao = "^\s*#?\s*$nome\s+.*$"
  if ($texto -match $padrao) { return $texto -replace $padrao, "$nome $valor" }
  return $texto + "$nome $valor"
}

$linhas = Definir $linhas 'PubkeyAuthentication' 'yes'
$linhas = Definir $linhas 'PasswordAuthentication' 'no'
$linhas = Definir $linhas 'PermitEmptyPasswords' 'no'
$linhas = Definir $linhas 'PermitRootLogin' 'no'
[IO.File]::WriteAllLines($conf, $linhas, (New-Object Text.UTF8Encoding $false))

Passo 'Usando PowerShell como shell da sessao'
# Sem isto cai-se no cmd.exe, onde nada deste projeto funciona como esperado.
if (-not (Test-Path 'HKLM:\SOFTWARE\OpenSSH')) { New-Item 'HKLM:\SOFTWARE\OpenSSH' -Force | Out-Null }
New-ItemProperty -Path 'HKLM:\SOFTWARE\OpenSSH' -Name DefaultShell `
  -Value 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe' `
  -PropertyType String -Force | Out-Null

Passo 'Fechando a porta 22 para fora'
# A regra que vem com o OpenSSH abre a 22 em TODOS os perfis, internet
# inclusive se a maquina apanhar um IP publico. Fica desligada, e entra uma
# so com origem limitada.
Get-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -ErrorAction SilentlyContinue |
  Disable-NetFirewallRule

$nome = 'SSH-Hub-Tailscale-LAN'
Get-NetFirewallRule -DisplayName $nome -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName $nome -Direction Inbound -Action Allow `
  -Protocol TCP -LocalPort 22 -Profile Any `
  -RemoteAddress @($REDE_TAILSCALE, $REDE_LOCAL) | Out-Null
Write-Host "   22 liberada so para $REDE_TAILSCALE e $REDE_LOCAL"

Passo 'Reiniciando o sshd'
Restart-Service sshd

Write-Host "`nPRONTO." -ForegroundColor Green
Get-Service sshd | Select-Object Name, Status, StartType | Format-Table -AutoSize
Write-Host 'Ligue-se com:'
Write-Host '  ssh -i ~/.ssh/meupc_ed25519 <usuario>@<ip-tailscale>' -ForegroundColor Yellow
