# Deploy na Oracle Cloud (Always Free)

O objetivo é o sistema rodar 24/7 sem depender de nenhum PC ligado. A cota
Always Free da Oracle é gratuita **por tempo indeterminado** (não é trial de 30
dias) e dá conta folgada de WAHA + app + Caddy.

## Por que uma VM, e não Vercel / Cloudflare Workers / Render free

Quatro características do sistema descartam serverless e planos que hibernam:

| Restrição | Consequência |
| --- | --- |
| O WAHA segura uma sessão do WhatsApp Web viva | Serviço que dorme derruba a sessão e exige QR code de novo |
| SSE em `/api/calls/stream` | Precisa de conexão HTTP aberta por horas |
| `PAUSE_REPLY_DELAY_MS` (5 min) via `setTimeout` | Processo que reinicia no meio **perde a confirmação no grupo** |
| Volumes `waha-sessions` e `app-data` | Precisa de disco que persiste |

---

## 0. A escolha irreversível: região de origem

No cadastro a Oracle pede a **home region**, e ela **não pode ser trocada
depois**. Recurso Always Free só pode ser criado nessa região — se escolher
errado, a saída é abrir outra conta.

- **São Paulo (`sa-saopaulo-1`) ou Vinhedo (`sa-vinhedo-1`)**: melhor latência
  pro painel, mas são as regiões com mais falta de capacidade ARM no Always
  Free. Você pode passar dias tomando `Out of host capacity`.
- **Região dos EUA** (`us-ashburn-1`, `us-phoenix-1`): capacidade ARM aparece
  com muito mais frequência.

Para este sistema a latência quase não importa: o painel é uma tela interna, e
o WAHA conversa com os servidores do WhatsApp, não com você. 120 ms num painel
ninguém percebe. **Se ARM não aparecer em São Paulo, não insista por dias —
vai de EUA.** O que importa é a máquina estar de pé.

## 1. Criar a VM

No console da Oracle: **Compute → Instances → Create instance**.

- **Imagem:** Canonical Ubuntu 24.04 (ou 22.04)
- **Shape:** `VM.Standard.A1.Flex` (ARM Ampere) com **2 OCPU / 12 GB** — está
  dentro do Always Free. Se der `Out of host capacity`, tente outro
  Availability Domain, ou tente mais tarde: é capacidade real esgotada na
  região, não erro de configuração. Alternativa que quase sempre tem vaga:
  `VM.Standard.E2.1.Micro` (AMD, 1 GB RAM) — nesse caso rode o WAHA com a
  engine `NOWEB`, que não sobe Chromium.
- **Salve a chave SSH privada** que o console oferece no momento da criação.
  Não dá pra baixar depois.
- Anote o **IP público**.

> A Oracle pode recuperar recursos Always Free que ficam idle por muito tempo.
> Este sistema tem tráfego constante (WhatsApp + healthcheck), então não cai
> nesse critério — mas vale manter um cartão validado na conta.

### Liberar 80/443 na rede

**Networking → Virtual Cloud Networks →** sua VCN **→ Security Lists →** a
default **→ Add Ingress Rules**, duas regras:

| Source CIDR | IP Protocol | Destination Port |
| --- | --- | --- |
| `0.0.0.0/0` | TCP | `80` |
| `0.0.0.0/0` | TCP | `443` |

Isso é só metade: a imagem Ubuntu da Oracle **também** bloqueia por iptables
dentro da VM. O script do passo 2 resolve essa parte.

---

## 2. Preparar a VM

```bash
ssh -i sua-chave.key ubuntu@SEU_IP
```

Copie o projeto. Rode isto **na sua máquina**, no **Git Bash** (não no
PowerShell), dentro da pasta do projeto:

```bash
# Empacota só o necessário: 132 KB em vez dos 90 MB de node_modules, que o
# Docker reinstala na VM de qualquer forma.
tar --exclude=node_modules --exclude=data --exclude=public --exclude=frontend/dist \
    -czf /tmp/app.tar.gz src frontend deploy package.json Dockerfile \
    .dockerignore docker-compose.prod.yml Caddyfile

ssh -i sua-chave.key ubuntu@SEU_IP 'mkdir -p ~/waha-chamados-automation'
scp -i sua-chave.key /tmp/app.tar.gz ubuntu@SEU_IP:~/
scp -i sua-chave.key .env ubuntu@SEU_IP:~/waha-chamados-automation/
ssh -i sua-chave.key ubuntu@SEU_IP 'tar xzf ~/app.tar.gz -C ~/waha-chamados-automation && rm ~/app.tar.gz'
```

O `.env` vai separado de propósito: ele não entra no pacote pra você não
espalhar segredo em tarball esquecido em `/tmp`.

De volta no SSH:

```bash
cd ~/waha-chamados-automation
chmod 600 .env            # o .env tem as credenciais do Supabase e a senha do painel
bash deploy/oracle-setup.sh
exit                      # sair e entrar de novo faz o grupo docker valer
```

O script instala Docker, libera 80/443 no iptables **antes** da regra REJECT da
Oracle, cria 2 GB de swap (a cota Always Free vem sem swap e o pico de memória
do WAHA na leitura do QR code é o momento mais provável de OOM kill) e liga
atualizações de segurança automáticas.

---

## 3. DNS e variáveis de produção

Aponte um subdomínio pro IP da VM — um registro **A**, ex.:
`automacao.cajupar.com → SEU_IP`. Se usar Cloudflare, deixe a nuvenzinha
**cinza (DNS only)** na primeira subida, senão o Let's Encrypt não valida.

Depois ajuste o `.env` na VM:

```bash
nano .env
```

```ini
DOMAIN=automacao.cajupar.com
ACME_EMAIL=seu.email@cajupar.com
DASHBOARD_PASSWORD=<senha forte, mínimo 12 caracteres>
DASHBOARD_SESSION_SECRET=<openssl rand -hex 32>
COOKIE_SECURE=true
```

O app **não sobe** se `DASHBOARD_PASSWORD`, `WAHA_WEBHOOK_SECRET`,
`WAHA_API_KEY`, as chaves do Supabase ou `TICKET_MENTION_NUMBER` estiverem
vazias — o erro no log diz exatamente qual falta. É proposital: subir o painel
sem senha na internet significa deixar o liga/desliga da automação aberto.

---

## 4. Subir

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml logs -f
```

O Caddy emite o certificado HTTPS sozinho em alguns segundos. Acesse
`https://automacao.cajupar.com` — deve aparecer a tela de login.

---

## 5. Conectar o WhatsApp (QR code)

Em produção o WAHA **não** publica porta: quem controla a sessão controla a
conta de WhatsApp da empresa, então o dashboard dele nunca fica na internet.
Acesse por túnel SSH — rode na **sua máquina**:

```powershell
ssh -i sua-chave.key -L 3000:localhost:3000 ubuntu@SEU_IP
```

Com o túnel aberto, vá em `http://localhost:3000` no navegador, entre com
`WAHA_DASHBOARD_USERNAME` / `WAHA_DASHBOARD_PASSWORD` e leia o QR code.

### Webhook da sessão

Configure a sessão `automacao-caju` com o **mesmo** webhook que você usa hoje:

- URL: `http://app:8080/webhooks/waha`
- Evento: `message`
- `customHeaders`: `X-Webhook-Secret: <valor de WAHA_WEBHOOK_SECRET>`

Sem esse header, **toda** mensagem é rejeitada com 401 e nenhum chamado abre.
Depois de configurar, valide mandando uma mensagem de teste no grupo e olhando
o painel.

---

## Operação

```bash
# ver logs
docker compose -f docker-compose.prod.yml logs -f app

# reiniciar depois de mudar o .env
docker compose -f docker-compose.prod.yml up -d

# atualizar o código (após novo scp)
docker compose -f docker-compose.prod.yml up -d --build

# backup dos volumes (sessão do WhatsApp + histórico do painel)
docker run --rm -v waha-chamados-automation_waha-sessions:/from \
  -v "$PWD":/to alpine tar czf /to/waha-sessions-backup.tar.gz -C /from .
```

Vale copiar o `waha-sessions-backup.tar.gz` pra fora da VM de vez em quando: é
o que evita ter que ler o QR code de novo se precisar recriar a instância.

## Limitação conhecida

A confirmação de pausa/despausa espera `PAUSE_REPLY_DELAY_MS` (5 min) num
`setTimeout` em memória ([src/server.js](src/server.js)). Se o container
reiniciar nessa janela, a pausa **fica registrada no Supabase** mas a mensagem
de confirmação nunca chega no grupo — e nada avisa. Na prática só acontece
durante deploy; se quiser eliminar de vez, o caminho é persistir as respostas
pendentes junto com o `callLog` e reenviar no boot.
