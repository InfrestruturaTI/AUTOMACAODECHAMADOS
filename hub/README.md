# Hub de Atendimento (WhatsApp)

Caixa de entrada multi-atendente para conversas **1:1** no WhatsApp, com painel
em extensão do Chrome. Sobe separado da automação de chamados da raiz deste
repositório, mas usa **a mesma instância do WAHA e o mesmo número**.

```
  Chrome (Side Panel)  ──REST + Socket.io──►  api  ──►  postgres
         ▲                                     │
         └────── notificações ──┐              ▼
                                └──  WAHA (do compose da raiz)  ──► WhatsApp
```

---

## Como os dois sistemas convivem

Eles dividem o número e o webhook (`message.any` chega aos dois), mas decidem
coisas diferentes com a mesma mensagem de grupo - nenhum dos dois descarta
nada:

| | Automação da raiz | Hub (esta pasta) |
|---|---|---|
| Trata | Grupo: aciona chamado / pausa | 1:1: fila de atendimento humano. Grupo: guarda e mostra (aba "Grupos"), e avisa só quando **mencionam** `MENTION_TARGETS` |
| Decide o quê | Abre chamado / pausa sozinha | Um humano responde (1:1). Grupo nunca recebe resposta automática |
| Guarda | `calls.json` (últimas 200) | Postgres (histórico completo, grupo incluído) |

O Hub nunca envia mensagem sozinho, em grupo nenhum - só sai mensagem quando
um atendente clica em enviar numa conversa 1:1. Por isso os dois sistemas não
competem: a automação da raiz pode abrir um chamado a partir de um grupo ao
mesmo tempo que o Hub grava a mesma mensagem no histórico e (se mencionar
`MENTION_TARGETS`) avisa o atendente - nenhuma das duas coisas manda
resposta nenhuma de volta ao grupo.

---

## Fase 1 — Infraestrutura

> Os comandos abaixo são **PowerShell** (o shell desta máquina). O Windows
> PowerShell 5.1 **não aceita `&&`** para encadear comandos — use `;`, ou uma
> linha de cada vez. `cp`, `ls` e `cat` existem como aliases, mas `curl` **não
> é o curl de verdade**: é um atalho para `Invoke-WebRequest`, com outros
> parâmetros. Por isso as chamadas HTTP aqui usam `Invoke-RestMethod`.

### 1. Configurar

```powershell
cd hub
Copy-Item .env.example .env
```

Gere o segredo do JWT e cole no `.env`:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

- `JWT_SECRET` — o valor gerado acima
- `WAHA_API_KEY` — **o mesmo** do `.env` da raiz
- `WEBHOOK_SECRET` — um segredo novo, só do Hub (pode ser diferente do da raiz)
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` — a sua primeira conta
- `POSTGRES_PASSWORD` — troque
- `MENTION_TARGETS` — opcional. Número(s)/LID(s), só dígitos, separados por
  vírgula, para o aviso "mencionaram você" num grupo. Vazio desliga o aviso.

### 2. Subir

Confirme que está **dentro de `hub/`** antes de correr isto. Na raiz, o mesmo
comando reconstrói a automação de chamados em vez do Hub:

```powershell
Get-Location        # tem de terminar em \claude\hub
docker compose up -d --build
docker compose logs -f api
```

Espere por estas linhas:

```
[bootstrap] schema aplicado
[bootstrap] administrador criado: voce@cajupar.com
Hub de Atendimento escutando na porta 4000
```

O administrador só é criado **uma vez**, com a tabela vazia. Depois disso,
mudar `ADMIN_PASSWORD` no `.env` não tem efeito nenhum — crie utilizadores por
`POST /api/auth/register`.

### 3. Ligar o webhook ⚠️

Este é o passo que pode partir o que já funciona. O WAHA aceita **vários**
webhooks por sessão — o Hub tem de ser **acrescentado** à lista, nunca
substituir o que lá está.

**Veja a configuração atual primeiro** e guarde o resultado — é dele que sai o
webhook da automação que não pode ser perdido:

```powershell
$waha   = "http://127.0.0.1:3000"
$key    = "<WAHA_API_KEY>"   # WAHA_API_KEY do .env da raiz
$sessao = "PAUSAFAST"       # WAHA_SESSION do .env da raiz - NAO e "default"

$atual = Invoke-RestMethod "$waha/api/sessions/$sessao" -Headers @{ "X-Api-Key" = $key }
$atual.config.webhooks | ConvertTo-Json -Depth 10
```

Anote a `url` e o `X-Webhook-Secret` que aparecerem. Depois mande a lista
**completa** de volta — a da automação **mais** a do Hub:

```powershell
$body = @{
  config = @{
    webhooks = @(
      # 1) A automação de chamados, exatamente como veio do GET acima.
      @{
        url    = "http://app:8080/webhooks/waha"
        events = @("message")
        customHeaders = @(@{ name = "X-Webhook-Secret"; value = "<WAHA_WEBHOOK_SECRET da raiz>" })
      },
      # 2) O Hub. Vai por host.docker.internal porque está noutro projeto
      #    compose - o nome "app" só resolve dentro da rede da raiz.
      @{
        url    = "http://host.docker.internal:4400/webhooks/waha"
        events = @("message.any", "message.ack", "message.reaction")
        customHeaders = @(@{ name = "X-Webhook-Secret"; value = "<WEBHOOK_SECRET do hub/.env>" })
      }
    )
  }
} | ConvertTo-Json -Depth 10

Invoke-RestMethod "$waha/api/sessions/$sessao" -Method Put `
  -Headers @{ "X-Api-Key" = $key } -ContentType "application/json" -Body $body
```

O primeiro bloco tem de bater **exatamente** com o que o `GET` devolveu. Se
não bater, a automação de chamados fica muda — e sem erro nenhum no log, que
é o pior tipo de falha.

> **`message.any`, e não `message`.** O evento `message` só entrega o que
> **chega**; o que sai do nosso número — alguém respondeu pelo celular ou pelo
> WhatsApp Web — nunca passava pelo Hub, e o painel mostrava meia conversa.
> O `message.any` traz as duas direções.
>
> Não ponha os dois na mesma lista: cada mensagem recebida chegaria duas vezes.
> Na automação da raiz deixe `message` como está — ela só trata do que chega.

Se `host.docker.internal` não resolver dentro do container do WAHA (acontece
em Docker nativo de Linux), a alternativa é ligar a API do Hub à rede do outro
projeto, acrescentando ao `docker-compose.yml` do Hub:

```yaml
    networks: [default, raiz]
networks:
  raiz:
    external: true
    name: claude_default
```

e usar `http://hub-api-1:4400/webhooks/waha` como URL.

Confirme que ficaram **dois**:

```powershell
(Invoke-RestMethod "$waha/api/sessions/$sessao" -Headers @{ "X-Api-Key" = $key }).config.webhooks.url
```

> O `WHATSAPP_HOOK_URL` por variável de ambiente **não serve** como atalho: não
> suporta `customHeaders`, e sem o header o webhook é rejeitado com 401.

### 4. Conferir

```powershell
Invoke-RestMethod http://localhost:4400/health
# status db waha
# ------ -- ----
# ok     ok WORKING
```

`db: ok` mas `waha` diferente de `WORKING` significa que o Hub está de pé e
o WhatsApp não — mande mensagem nenhuma sairá.

### 5. Acesso fora do localhost

O `cloudflared` já está instalado nesta máquina.

**Túnel rápido (teste).** A URL muda a cada arranque:

```powershell
cloudflared tunnel --url http://localhost:4400
```

Ele imprime algo como `https://xyz-abc-123.trycloudflare.com`. Cole essa URL
nas **Definições** da extensão. O `manifest.json` já autoriza
`https://*.trycloudflare.com/*`, então funciona sem recompilar.

**Túnel nomeado (uso diário).** URL fixa, exige conta Cloudflare e um domínio:

```powershell
cloudflared tunnel login
cloudflared tunnel create atendimento-caju
cloudflared tunnel route dns atendimento-caju hub.cajupar.com
cloudflared tunnel run --url http://localhost:4400 atendimento-caju
```

Com domínio próprio é preciso **acrescentá-lo ao `host_permissions`** do
[manifest.json](extension/public/manifest.json) e reconstruir a extensão — o
Chrome bloqueia pedidos para hosts que não estão lá:

```json
"host_permissions": [
  "http://localhost:4400/*",
  "http://127.0.0.1:4400/*",
  "https://hub.cajupar.com/*"
]
```

Para o túnel subir junto com a máquina:
`cloudflared service install` (ver docs do Cloudflare).

#### O que muda e o que não muda

| | |
|---|---|
| Endereço na extensão | Passa a ser a URL do túnel |
| Webhook no WAHA | **Não mexer** — continua local, `host.docker.internal:4400` |
| `MEDIA_BASE_URL` | **Não mexer** — quem busca o anexo é o WAHA, de dentro do Docker |
| CORS | Já fixo no ID da extensão; vale de qualquer rede |
| Socket.io | Passa a WSS pelo túnel; o Cloudflare suporta WebSocket |

#### Antes de deixar exposto

> O Postgres e o painel do WAHA ficam presos a `127.0.0.1` de propósito. Quem
> controla a sessão do WAHA controla a conta de WhatsApp da empresa — isso
> nunca pode ir para a internet. O túnel publica **apenas** a API do Hub.

Mesmo publicando só a API, fica exposto:

- **`/api/auth/login`** — protegido por limite de 10 falhas por conta em 10 min.
  Use senhas fortes mesmo assim; `<DASHBOARD_PASSWORD>` é curta para algo alcançável de fora.
- **`/media/<uuid>`** — sem autenticação, por desenho (quem busca é o WAHA, que
  não tem JWT). Os nomes são UUID aleatórios, mas quem tiver o link vê o anexo.
- **`/webhooks/waha`** — protegido pelo `WEBHOOK_SECRET`, que é forte.

O JWT continua sem revogação: um token roubado vale até expirar (12 h). Numa
rede interna isso era aceitável; exposto à internet, pesa mais. Para reduzir,
baixe `JWT_TTL_HOURS`.

---

## Fase 3 — Instalar a extensão

```powershell
cd extension
npm install
npm run build
```

No Chrome:

1. `chrome://extensions` → ligar **Modo de programador**
2. **Carregar sem compactação** → escolher a pasta `hub/extension/dist`
3. Clicar no ícone da extensão abre o painel lateral

Na primeira abertura, clique no endereço da API em baixo do formulário e
confirme que aponta para `http://localhost:4400`.

### Fechar o CORS depois de instalar

Enquanto `ALLOWED_ORIGINS` estiver vazio, a API aceita **qualquer** extensão do
Chrome. Depois de instalar, copie o ID em `chrome://extensions` e fixe:

No `.env`:

```
ALLOWED_ORIGINS=chrome-extension://abcdefghijklmnopabcdefghijklmnop
```

E recarregue a API (a partir de `hub/`):

```powershell
docker compose up -d
```

O ID muda sempre que a pasta é recarregada como "sem compactação" — por isso o
modo permissivo existe durante o desenvolvimento.

---

## Como funciona

**Mensagem a chegar.** WAHA → `POST /webhooks/waha` → o segredo é conferido →
numa transacção: contacto criado/atualizado, ticket aberto (ou o aberto
reaproveitado), mensagem gravada (com as menções, se for grupo) → eventos no
socket → a extensão atualiza a lista e notifica - em grupo, só se a mensagem
mencionar `MENTION_TARGETS`.

**Mensagem a sair.** A extensão faz `POST /api/tickets/:id/messages` → a
mensagem é gravada como `PENDING` **antes** de chamar o WAHA → aparece logo na
conversa com um relógio → o WAHA aceita → passa a `SENT` → os ACKs vão
subindo para `DELIVERED` e `READ`.

A ordem importa: se gravássemos depois do envio e o processo caísse no meio, o
cliente receberia uma mensagem que não existe no histórico de ninguém.

### Decisões que fogem à especificação

**Não há Redis.** Ele serve para sincronizar WebSockets entre várias instâncias
da API. Com uma instância só, o Socket.io em memória resolve e o Redis seria
mais um container para manter de pé sem ganho. Quando houver uma segunda
instância, acrescenta-se o adaptador.

**Um ticket aberto por contacto**, garantido por índice parcial
(`tickets_um_aberto_por_contacto`). Sem ele, duas mensagens seguidas abririam
duas conversas. Ticket encerrado + mensagem nova = ticket novo, de propósito.

**`contacts.wa_chat_id`** guarda o endereço de resposta tal como veio
(`@c.us` ou `@lid`). O WhatsApp migrou contas para o formato LID e enviar para
o `@c.us` de uma conta migrada falha com *"No LID for user"* — montar o
endereço a partir do telefone não funciona.

**`messages.waha_message_id` é único.** O WAHA reenvia webhooks em retry; sem
isto a mesma mensagem apareceria várias vezes na conversa.

**Responder assume a conversa.** Exigir dois cliques só produzia conversas com
dois donos.

---

## Limitações conhecidas

**Sem notificação com o painel fechado.** Em Manifest V3 o service worker é
terminado após ~30 s sem trabalho e não segura um WebSocket de forma fiável.
Quem mantém a ligação é o Side Panel, e as notificações saem dele. Painel
fechado, nenhum aviso. Resolver isto exigiria *push* por servidor (FCM) —
possível, mas é outro bocado de infraestrutura.

**JWT não é revogável.** Não há lista de tokens inválidos: o `logout` só marca
o atendente como offline. Um token roubado vale até expirar (`JWT_TTL_HOURS`,
12 h por omissão). Para uma rede interna isto é aceitável; se deixar de ser,
é preciso guardar as sessões em banco.

**Ficheiros não são limpos.** Tudo o que é anexado fica no volume `hub-media`
para sempre. Num uso intenso, convém uma rotina de limpeza.

**`/media` não pede autenticação** — quem busca o ficheiro é o container do
WAHA, que não tem JWT. A protecção é o nome ser um UUID aleatório e a porta
não estar publicada para fora da máquina.

---

## Rotas

| Método | Rota | Para quê |
|---|---|---|
| `POST` | `/api/auth/login` | Entrar; devolve o JWT |
| `GET` | `/api/auth/me` | Validar a sessão |
| `POST` | `/api/auth/logout` | Marcar offline |
| `PATCH` | `/api/auth/me/status` | `ONLINE` / `BUSY` / `OFFLINE` |
| `POST` | `/api/auth/register` | Criar atendente (**ADMIN**) |
| `GET` | `/api/auth/users` | Lista de atendentes |
| `GET` | `/api/tickets` | Caixa de entrada (`?status=`, `?assigned=me\|none`) |
| `GET` | `/api/tickets/counters` | Contadores do cabeçalho |
| `GET` | `/api/tickets/:id/messages` | Histórico da conversa |
| `POST` | `/api/tickets/:id/messages` | Responder |
| `POST` | `/api/tickets/:id/assign` | Assumir / transferir |
| `POST` | `/api/tickets/:id/close` | Encerrar |
| `POST` | `/api/tickets/:id/read` | Zerar não lidas |
| `GET` `PATCH` | `/api/contacts`, `/api/contacts/:id` | Ficha do cliente |
| `POST` | `/api/media` | Subir anexo |
| `POST` | `/webhooks/waha` | Entrada do WAHA (sem JWT, usa segredo) |
| `GET` | `/health` | Estado do banco e da sessão |

### Eventos do Socket.io

| Evento | Direcção | Quando |
|---|---|---|
| `ticket:join` / `ticket:leave` | cliente → servidor | Abrir / fechar conversa |
| `ticket:updated` | servidor → todos | Ticket mudou de estado ou subiu na lista |
| `message:new` | servidor → sala do ticket | Mensagem nova |
| `message:updated` | servidor → sala do ticket | Mudou o recibo (enviado/entregue/lido) |
| `inbox:new_message` | servidor → todos | Dispara a notificação do sistema |

---

## Resolver problemas

**Nada chega ao Hub.** Confirme que o webhook está mesmo registado
(`GET /api/sessions/$sessao`) e que o `X-Webhook-Secret` bate certo com o
`WEBHOOK_SECRET`. Segredo errado devolve 401 e o WAHA não avisa.

**Grupo não avisa quando me mencionam.** Confirme `MENTION_TARGETS` no
`.env` do Hub - vazio desliga o aviso de propósito (ver `waha/mentions.js`).
Confirme também que o número/LID está sem máscara, só dígitos, e que a
extensão tem "notificações" ligado em Definições.

**`waha: erro connect ECONNREFUSED` no `/health`.** O container não alcança o
WAHA. Em Linux, confirme o `extra_hosts` do compose. Confirme também que o
compose da raiz está de pé.

**A extensão diz "Não foi possível falar com a API".** Endereço errado nas
Definições, ou a API não está a correr. Teste com
`Invoke-RestMethod http://localhost:4400/health`.

**Erro de CORS no console.** `ALLOWED_ORIGINS` está preenchido com um ID
diferente do actual da extensão. Recarregar a extensão sem compactação muda
o ID.
