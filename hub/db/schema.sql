-- Schema do Hub de Atendimento.
-- Roda sozinho no primeiro boot do Postgres (docker-entrypoint-initdb.d) e e
-- idempotente, entao da pra reaplicar a mao sem derrubar nada.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Os enums vem com guarda porque CREATE TYPE nao aceita IF NOT EXISTS.
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('ADMIN', 'AGENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE user_status AS ENUM ('ONLINE', 'OFFLINE', 'BUSY');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ticket_status AS ENUM ('PENDING', 'IN_PROGRESS', 'CLOSED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE sender_type AS ENUM ('CLIENT', 'AGENT', 'BOT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE message_status AS ENUM ('PENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT        NOT NULL,
  email         TEXT        NOT NULL UNIQUE,
  password_hash TEXT        NOT NULL,
  role          user_role   NOT NULL DEFAULT 'AGENT',
  status        user_status NOT NULL DEFAULT 'OFFLINE',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- E-mail e case-insensitive na pratica: sem isto, "Ana@x.com" e "ana@x.com"
-- viram duas contas.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users (lower(email));


CREATE TABLE IF NOT EXISTS contacts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_number TEXT        NOT NULL UNIQUE,  -- so digitos, ex: 5511999999999
  -- Endereco real de resposta no WhatsApp, como veio no webhook ("...@c.us" ou
  -- "...@lid"). NAO da pra montar isto a partir do telefone: o WhatsApp migrou
  -- contas pro formato LID e enviar pro @c.us de uma conta migrada falha com
  -- "No LID for user". Guardar o endereco de origem evita o problema inteiro
  -- nas respostas; so quem inicia conversa precisa resolver via API.
  wa_chat_id   TEXT,
  name         TEXT,
  email        TEXT,
  tags         TEXT[]      NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);


CREATE TABLE IF NOT EXISTS tickets (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id       UUID          NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  assigned_user_id UUID          REFERENCES users(id) ON DELETE SET NULL,
  status           ticket_status NOT NULL DEFAULT 'PENDING',
  -- Fora da spec, mas a caixa de entrada precisa ordenar por "quem falou por
  -- ultimo" sem varrer messages a cada render.
  last_message_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  unread_count     INTEGER       NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- Regra central do roteamento: um contacto so pode ter UM ticket aberto por
-- vez. E este indice que faz a mensagem nova cair na conversa existente em vez
-- de abrir um ticket a cada mensagem.
CREATE UNIQUE INDEX IF NOT EXISTS tickets_um_aberto_por_contacto
  ON tickets (contact_id)
  WHERE status <> 'CLOSED';

CREATE INDEX IF NOT EXISTS tickets_status_idx     ON tickets (status, last_message_at DESC);
CREATE INDEX IF NOT EXISTS tickets_assigned_idx   ON tickets (assigned_user_id, last_message_at DESC);


CREATE TABLE IF NOT EXISTS messages (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id      UUID           NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  sender_type    sender_type    NOT NULL,
  -- Qual atendente mandou (nulo quando veio do cliente ou do bot).
  sender_user_id UUID           REFERENCES users(id) ON DELETE SET NULL,
  content        TEXT           NOT NULL DEFAULT '',
  media_url      TEXT,
  media_mimetype TEXT,
  message_status message_status NOT NULL DEFAULT 'SENT',
  -- Id da mensagem no WhatsApp. Serve pra dois fins: deduplicar o reenvio de
  -- webhook (o WAHA repete evento em retry) e casar o ACK de entregue/lido com
  -- a linha certa.
  waha_message_id TEXT UNIQUE,
  created_at     TIMESTAMPTZ    NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS messages_ticket_idx ON messages (ticket_id, created_at);


-- Colunas acrescentadas depois da primeira versao. Vao em ALTER separado
-- porque CREATE TABLE IF NOT EXISTS nao mexe numa tabela que ja existe - sem
-- isto, quem ja tinha o banco criado nunca receberia estas colunas.
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS is_group BOOLEAN NOT NULL DEFAULT false;
-- Em grupo, cada mensagem tem um autor diferente do "contacto" (que e o
-- proprio grupo). Em conversa 1:1 fica nulo.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS author_name TEXT;

CREATE INDEX IF NOT EXISTS contacts_is_group_idx ON contacts (is_group);

-- Arquivar e silenciar, como no WhatsApp. Arquivar NAO encerra o atendimento:
-- so tira da lista principal, e a conversa volta sozinha se o cliente falar.
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS muted BOOLEAN NOT NULL DEFAULT false;

-- Nota interna: fica no historico da conversa mas NUNCA vai para o WhatsApp.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_internal BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS tickets_archived_idx ON tickets (archived_at);

-- Fixar no topo, como no WhatsApp.
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ;

-- Responder citando: guarda o id da mensagem citada no WhatsApp, para o
-- WAHA a referenciar e para o painel desenhar o trecho citado.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_waha_id TEXT;

CREATE INDEX IF NOT EXISTS tickets_pinned_idx ON tickets (pinned_at);

-- Quem falou, em grupo: o JID do participante. Guardado para resolver o nome
-- do autor de uma mensagem CITADA (o webhook da citacao so traz o id dele).
ALTER TABLE messages ADD COLUMN IF NOT EXISTS author_id TEXT;

-- Instantaneo do texto citado, como veio no webhook. E preciso porque a
-- mensagem citada costuma ser anterior ao nosso historico - sem a copia, a
-- citacao apareceria vazia e o contexto perdia-se.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_snippet TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_author_id TEXT;

CREATE INDEX IF NOT EXISTS messages_author_idx ON messages (author_id);

-- Resposta que saiu do NOSSO numero sem passar pelo Hub: alguem respondeu pelo
-- telemovel ou pelo WhatsApp Web. Entra no historico como AGENT, mas sem
-- sender_user_id - nao ha utilizador do painel por tras dela. A coluna existe
-- para a bolha poder dizer de onde veio, em vez de parecer resposta da equipa.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS from_phone BOOLEAN NOT NULL DEFAULT false;

-- Conversa respondida POR FORA do Hub sem ninguem ter assumido.
--
-- Nao e o mesmo que ter atendente: o atendimento aconteceu (alguem respondeu
-- pelo telemovel), mas nao ha utilizador do painel por tras dele. Guardar o
-- instante permite tirar a conversa da fila - ela ja foi tratada - e ao mesmo
-- tempo dizer na lista que foi tratada SEM dono, que e a diferenca que
-- interessa a quem coordena.
--
-- Volta a null assim que alguem assume, ou assim que o cliente fala de novo.
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS answered_externally_at TIMESTAMPTZ;


-- Quem foi @mencionado na mensagem (so existe em grupo). Guarda os JIDs/
-- numeros tal como vieram do webhook - quem decide se isso significa "alguem
-- foi mencionado" e a aplicacao, comparando com MENTION_TARGETS (ver
-- waha/mentions.js), nunca o banco.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS mentioned_ids TEXT[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS messages_mentioned_ids_idx ON messages USING GIN (mentioned_ids);

-- Quantas mensagens desta conversa mencionaram o MENTION_TARGETS configurado
-- e ainda nao foram vistas. Separado de unread_count porque uma conversa de
-- grupo tem centenas de mensagens nao lidas e so uma pode ser a que importa -
-- e essa diferenca e o que a lista precisa de mostrar.
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS unread_mentions INTEGER NOT NULL DEFAULT 0;


-- Reacoes (o emoji que se cola numa mensagem).
--
-- A chave primaria e (mensagem, autor): no WhatsApp cada pessoa tem UMA
-- reacao por mensagem, e reagir de novo substitui a anterior. Retirar a
-- reacao chega como emoji vazio, e aqui vira DELETE.
CREATE TABLE IF NOT EXISTS message_reactions (
  message_id  UUID        NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  -- JID de quem reagiu; para o atendente, o id do utilizador do painel.
  author_id   TEXT        NOT NULL,
  author_name TEXT,
  emoji       TEXT        NOT NULL,
  from_me     BOOLEAN     NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, author_id)
);

CREATE INDEX IF NOT EXISTS message_reactions_msg_idx ON message_reactions (message_id);


-- Foto de perfil, guardada por ENDERECO do WhatsApp - contacto, grupo ou
-- participante de grupo sao todos "um id" aqui, e e por isso que isto e uma
-- tabela a parte e nao uma coluna em contacts: quem fala num grupo tem foto e
-- nunca foi contacto nosso.
--
-- `media_url` e um caminho NOSSO ("/media/xxx.jpg"). A URL que o WhatsApp
-- devolve vem assinada e expira em horas - guardar o endereco dava foto
-- quebrada no dia seguinte, o mesmo problema que mediaService ja resolve para
-- os anexos. NULL = perguntamos e a pessoa nao tem foto.
--
-- `checked_at` evita voltar a perguntar por quem nao tem foto a cada arranque.
CREATE TABLE IF NOT EXISTS avatars (
  wa_chat_id TEXT PRIMARY KEY,
  media_url  TEXT,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- Eventos da loja.
--
-- Origem: a Ordem de Servico que a coordenacao manda em PDF nos grupos. O
-- `numero_os` e UNIQUE porque e ele que identifica o evento no mundo real -
-- a mesma OS reenviada no grupo (acontece bastante) atualiza a linha em vez
-- de criar um evento duplicado na agenda.
--
-- Os dados do cliente ficam AQUI, soltos, e nao numa tabela `clients`
-- propria: o cliente de evento e de uma festa so, nao tem historico de
-- atendimento, e normalizar isso daria uma tabela cheia de linhas de uso
-- unico so para fazer um JOIN a mais em cada consulta da agenda.
CREATE TABLE IF NOT EXISTS events (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_os          TEXT        NOT NULL UNIQUE,

  unidade            TEXT        NOT NULL,
  cidade_uf          TEXT,
  tipo               TEXT,
  data_evento        DATE        NOT NULL,
  inicio             TIME        NOT NULL,
  termino            TIME,
  convidados         INTEGER,
  area               TEXT,

  cliente_nome         TEXT,
  cliente_documento    TEXT,
  cliente_razao_social TEXT,
  cliente_endereco     TEXT,
  cliente_telefone     TEXT,
  cliente_email        TEXT,

  coordenador_nome   TEXT,
  coordenador_email  TEXT,

  pacote             TEXT,
  cardapio           TEXT,
  bebidas            TEXT,
  restricoes         TEXT,

  valor_pessoa       NUMERIC(12,2),
  total_estimado     NUMERIC(12,2),
  forma_pagamento    TEXT,
  condicao_pagamento TEXT,
  status_pagamento   TEXT,

  observacoes        TEXT,

  -- De onde veio: o anexo original e a conversa onde foi enviado. Serve para
  -- abrir a OS em PDF a partir da agenda e para saber quem mandou.
  os_media_url       TEXT,
  ticket_id          UUID REFERENCES tickets(id) ON DELETE SET NULL,
  enviado_por        TEXT,

  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A agenda e sempre lida por data; a listagem por loja e o segundo corte.
CREATE INDEX IF NOT EXISTS events_data_idx    ON events (data_evento, inicio);
CREATE INDEX IF NOT EXISTS events_unidade_idx ON events (unidade, data_evento);

-- Reserva criada a mao no painel nao tem numero de OS. UNIQUE continua a
-- valer para quem tem: no Postgres, varios NULL nao conflitam entre si.
ALTER TABLE events ALTER COLUMN numero_os DROP NOT NULL;

-- Ciclo de vida da reserva. O espaco so fica MESMO preso quando o cliente
-- paga - por isso PRE_RESERVA e o estado inicial, e nao "confirmado".
DO $$ BEGIN
  CREATE TYPE event_status AS ENUM ('PRE_RESERVA', 'CONFIRMADO', 'REALIZADO', 'CANCELADO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE events ADD COLUMN IF NOT EXISTS status event_status NOT NULL DEFAULT 'PRE_RESERVA';
-- MANUAL (cadastrado no painel) ou OS_PDF (lido da Ordem de Servico).
ALTER TABLE events ADD COLUMN IF NOT EXISTS origem TEXT NOT NULL DEFAULT 'MANUAL';

-- O sinal e o que separa o espaco. Guardado a parte do `status_pagamento`,
-- que e texto livre vindo da OS e nao da para contar em cima.
ALTER TABLE events ADD COLUMN IF NOT EXISTS valor_sinal NUMERIC(12,2);

-- O resto da secao de faturamento da OS. Sem estes campos a ficha do evento
-- mostrava um total que ninguem conseguia conferir - faltava de onde ele veio.
ALTER TABLE events ADD COLUMN IF NOT EXISTS subtotal       NUMERIC(12,2);
ALTER TABLE events ADD COLUMN IF NOT EXISTS taxa_servico   NUMERIC(12,2);
ALTER TABLE events ADD COLUMN IF NOT EXISTS saldo          NUMERIC(12,2);
ALTER TABLE events ADD COLUMN IF NOT EXISTS data_pagamento DATE;
ALTER TABLE events ADD COLUMN IF NOT EXISTS coordenador_telefone TEXT;
ALTER TABLE events ADD COLUMN IF NOT EXISTS recebido_por   TEXT;
ALTER TABLE events ADD COLUMN IF NOT EXISTS sinal_pago_em TIMESTAMPTZ;
ALTER TABLE events ADD COLUMN IF NOT EXISTS criado_por UUID REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS events_status_idx ON events (status, data_evento);

-- Dois eventos no MESMO espaco, na mesma loja, no mesmo dia e com horarios
-- que se cruzam nao podem existir - e exatamente isso que o cliente paga para
-- evitar. A aplicacao tambem verifica, para poder dizer COM QUAL evento houve
-- choque; esta restricao e a garantia de ultimo recurso, a que nenhuma
-- corrida entre dois atendentes a reservar ao mesmo tempo escapa.
--
-- Cancelado nao ocupa espaco, e evento sem espaco definido nao entra na conta.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Dentro de um bloco que APANHA o erro de proposito: se um dia existir uma
-- linha que viola isto, a restricao nao e criada e fica um aviso no log - mas
-- a API SOBE. Sem esta guarda, um choque de agenda derrubava o atendimento
-- inteiro no arranque seguinte, que seria trocar um problema por outro pior.
DO $$ BEGIN
  ALTER TABLE events DROP CONSTRAINT IF EXISTS events_sem_choque_de_espaco;
  ALTER TABLE events ADD CONSTRAINT events_sem_choque_de_espaco
    EXCLUDE USING gist (
      upper(unidade) WITH =,
      upper(area)    WITH =,
      data_evento    WITH =,
      tsrange(
        ('2000-01-01'::date + inicio)::timestamp,
        COALESCE(
          -- Evento que atravessa a meia-noite (22h as 2h) tem termino MENOR
          -- que o inicio; sem somar o dia, o intervalo saia invertido e o
          -- Postgres recusava a linha com um erro que nao explica nada.
          ('2000-01-01'::date + termino)::timestamp
            + CASE WHEN termino <= inicio THEN interval '1 day' ELSE interval '0' END,
          ('2000-01-01'::date + inicio)::timestamp + interval '4 hours'
        ),
        '[)'
      ) WITH &&
    )
    WHERE (status <> 'CANCELADO' AND area IS NOT NULL);
EXCEPTION WHEN others THEN
  RAISE WARNING '[events] choque de espaco nos dados - restricao nao aplicada: %', SQLERRM;
END $$;

-- O trigger de updated_at fica no fim do ficheiro, junto com o do ticket:
-- a funcao que ele chama so e criada la.


-- Memoria do vigia de disco do Sentinela.
--
-- Guarda o ULTIMO aviso enviado por unidade de armazenamento, e e so por
-- causa dela que o grupo nao recebe a mesma mensagem de 15 em 15 minutos
-- enquanto o disco continua cheio. Tambem e o que permite avisar quando o
-- espaco volta ao normal - sem saber que houve um alerta aberto, nao havia
-- como saber que ele fechou.
CREATE TABLE IF NOT EXISTS disk_alerts (
  machine_id   TEXT        NOT NULL,
  drive        TEXT        NOT NULL,
  hostname     TEXT,
  free_pct     REAL,
  avisado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Nulo enquanto o disco continua cheio; preenchido quando normaliza.
  resolvido_em TIMESTAMPTZ,
  PRIMARY KEY (machine_id, drive)
);

-- Um relatorio por dia, e so um.
--
-- A chave primaria E a regra: o dia so entra uma vez, e quem tentar inserir
-- de novo nao insere nada. Isso resolve o caso de duas rondas caírem no mesmo
-- instante (reinicio da API no horario do relatorio, por exemplo) sem
-- precisar de bloqueio nenhum - o banco e que decide quem foi primeiro.
CREATE TABLE IF NOT EXISTS disk_report (
  dia        DATE        PRIMARY KEY,
  enviado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  discos     INTEGER     NOT NULL DEFAULT 0
);


-- updated_at do ticket sempre coerente, venha a alteracao de onde vier.
CREATE OR REPLACE FUNCTION toca_updated_at() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tickets_updated_at ON tickets;
CREATE TRIGGER tickets_updated_at
  BEFORE UPDATE ON tickets
  FOR EACH ROW EXECUTE FUNCTION toca_updated_at();

DROP TRIGGER IF EXISTS events_updated_at ON events;
CREATE TRIGGER events_updated_at
  BEFORE UPDATE ON events
  FOR EACH ROW EXECUTE FUNCTION toca_updated_at();

-- Desativar em vez de apagar: o atendente que saiu da empresa continua
-- nomeado nas conversas que atendeu. Apagar a linha poria `sender_user_id` a
-- NULL (ON DELETE SET NULL) e o historico perderia o autor - "quem respondeu
-- isto?" e justamente a pergunta que se faz ao reabrir um chamado antigo.
-- Conta inativa nao faz login e nao aparece na transferencia.
ALTER TABLE users ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;

-- Certificados digitais A1 por loja.
--
-- Certificado vencido para a emissao de nota fiscal na loja - e so se descobre
-- quando o caixa trava com o cliente em frente. A planilha que circulava por
-- WhatsApp nao avisa ninguem; aqui a data fica a vista e o vigia cobra antes.
--
-- `sigla` e a chave de negocio (CPAN, NZAC, FBSG...) e e por ela que se fala
-- das lojas no dia a dia, entao e ela que tem de ser unica - nao o CNPJ, que
-- se repete entre lojas da mesma empresa.
CREATE TABLE IF NOT EXISTS certificates (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sigla       TEXT        NOT NULL UNIQUE,
  loja        TEXT,
  cnpj        TEXT,
  expires_at  DATE        NOT NULL,
  observacao  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS certificates_expires_idx ON certificates (expires_at);

DROP TRIGGER IF EXISTS certificates_updated_at ON certificates;
CREATE TRIGGER certificates_updated_at
  BEFORE UPDATE ON certificates
  FOR EACH ROW EXECUTE FUNCTION toca_updated_at();
