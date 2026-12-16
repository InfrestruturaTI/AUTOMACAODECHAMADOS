/**
 * Normaliza o evento de mensagem do WAHA.
 * Referencia: https://waha.devlike.pro (webhooks -> event "message")
 *
 * {
 *   event: "message",
 *   session: "PAUSAFAST",
 *   payload: {
 *     id: "true_5511999999999@c.us_ABCDEF123",
 *     timestamp: 1700000000,
 *     from: "5511999999999@c.us",      // em grupo, e o JID do GRUPO
 *     participant: "5511888888888@c.us", // so em grupo: quem falou
 *     fromMe: false,
 *     body: "boa tarde, preciso de ajuda",
 *     pushName: "Joao Silva",
 *     hasMedia: false,
 *     media: { url, mimetype, filename }
 *   }
 * }
 */

const { extractMentionedIds, extractTextMentions } = require('./mentions');

function ehGrupo(chatId) {
  return String(chatId ?? '').endsWith('@g.us');
}

/**
 * Coisas que o WhatsApp entrega como "mensagem" mas que ninguem escreveu.
 *
 *  - `revoked`: a mensagem foi apagada. Nao ha o que mostrar.
 *  - `album`: so o embrulho de um conjunto de fotos; as fotos chegam logo a
 *    seguir como mensagens proprias. Gravar o embrulho dava uma bolha vazia.
 *  - o resto sao avisos do sistema (entrou no grupo, mudou de numero...).
 */
const NAO_E_MENSAGEM = new Set([
  'revoked',
  'album',
  'notification_template',
  'message_history_notice',
  'gp2',
  'e2e_notification',
  'protocol',
  'ciphertext',
]);

/**
 * Em mensagem de GRUPO, `from` e o JID do grupo e quem realmente falou vem em
 * `participant` (campo do engine WEBJS; `author` e o nome usado noutras
 * versoes, mantido como alternativa). Em 1:1 nenhum dos dois existe.
 */
function autorDe(payload) {
  const bruto =
    payload.participant ??
    payload.author ??
    payload._data?.id?.participant?._serialized ??
    payload._data?.author?._serialized ??
    null;
  return typeof bruto === 'string' ? bruto : null;
}

/**
 * Qual conversa a mensagem pertence.
 *
 * Em mensagem que SAIU (`fromMe`), `from` e o NOSSO proprio numero e o
 * interlocutor esta em `to`. Usar `from` nesse caso criaria um contacto "eu
 * mesmo" e tudo o que fosse respondido pelo telemovel - para quem quer que
 * fosse - cairia numa unica conversa falsa.
 */
function chatDe(payload) {
  if (payload.fromMe !== true) return payload.from ?? '';

  const alvo =
    payload.to ??
    payload._data?.id?.remote?._serialized ??
    payload._data?.to?._serialized ??
    null;
  if (typeof alvo === 'string' && alvo) return alvo;

  // Ultimo recurso: o id traz o chat no meio ("true_<chat>_<stanza>").
  const doId = /^(?:true|false)_([^_]+)_/.exec(String(payload.id ?? ''));
  return doId ? doId[1] : (payload.from ?? '');
}

function parseMensagem(body) {
  const payload = body?.payload ?? {};
  const fromMe = payload.fromMe === true;
  const chatId = chatDe(payload);
  if (!chatId) return null;

  const tipo = payload._data?.type ?? payload.type ?? null;
  if (tipo && NAO_E_MENSAGEM.has(tipo)) return null;

  const texto = (payload.body ?? '').trim();
  const media = payload.media ?? null;

  /**
   * So se deixa cair o que nao tem MESMO nada.
   *
   * Antes exigia-se texto ou um ficheiro ja descarregado, e isso engolia a
   * mensagem inteira quando o WhatsApp dizia ter anexo mas o WAHA ainda nao
   * nos tinha dado o ficheiro - figurinha e foto sem legenda desapareciam do
   * historico sem deixar rasto. Uma bolha a dizer "anexo" e muito melhor que
   * um buraco: pelo menos sabe-se que ali houve conversa.
   */
  const temAnexo = Boolean(media?.url) || payload.hasMedia === true;
  if (!texto && !temAnexo) return null;

  const grupo = ehGrupo(chatId);
  // `pushName`/`notifyName` e sempre o nome de QUEM FALOU. Em 1:1 isso e o
  // proprio contacto; em grupo e so o autor da mensagem - o nome do grupo vem
  // depois, por sincronizacao (ver grupoService).
  const nomeDeQuemFalou = payload._data?.notifyName ?? payload.pushName ?? null;

  // Citacao: o WAHA entrega `replyTo` com o id, o autor e o CORPO da mensagem
  // citada. Guardamos o corpo tal como veio, porque a citada e quase sempre
  // mais antiga do que o nosso historico.
  const citada = payload.replyTo ?? null;
  const citadaId = citada?.id ?? payload._data?.quotedStanzaID ?? null;
  const citadaAutor =
    citada?.participant?._serialized ??
    payload._data?.quotedParticipant?._serialized ??
    null;

  return {
    wahaMessageId: payload.id ?? null,
    chatId,
    ehGrupo: grupo,
    citacao: citadaId
      ? {
          id: citadaId,
          texto: citada?.body ?? payload._data?.quotedMsg?.body ?? '',
          autorId: typeof citadaAutor === 'string' ? citadaAutor : null,
        }
      : null,
    // Parte numerica do endereco. Em conta migrada pra LID nao e um telefone
    // discavel, e em grupo e o id do grupo - mas continua sendo a chave
    // estavel da conversa.
    phone: chatId.replace(/@c\.us$|@lid$|@g\.us$/i, '').replace(/\D/g, ''),
    // Em mensagem nossa quem "falou" somos nos: gravar esse nome aqui baptizaria
    // o contacto do cliente com o nome da nossa propria conta.
    nome: grupo || fromMe ? null : nomeDeQuemFalou,
    autorId: grupo && !fromMe ? autorDe(payload) : null,
    autorNome: grupo && !fromMe ? nomeDeQuemFalou : null,
    // So em grupo: 1:1 nao tem "@mencao" nenhuma, e @numero no texto de uma
    // conversa privada e so o cliente a escrever um numero de telefone.
    mentionedIds: grupo
      ? [...extractMentionedIds(payload), ...extractTextMentions(texto)]
      : [],
    texto,
    fromMe,
    timestamp: payload.timestamp ?? null,
    media: media?.url
      ? { url: media.url, mimetype: media.mimetype ?? null, filename: media.filename ?? null }
      : // Anexo que o WhatsApp anuncia mas cujo ficheiro nao recebemos: guarda-se
        // o tipo na mesma, para a bolha dizer QUE anexo era em vez de nada.
        temAnexo
        ? { url: null, mimetype: payload._data?.mimetype ?? null, filename: null }
        : null,
  };
}

/**
 * Evento "message.ack": o WhatsApp confirmou entrega/leitura.
 * ack: 1 = SENT, 2 = DELIVERED, 3 = READ (0 = pendente, -1 = erro).
 */
const ACK_PARA_STATUS = { '-1': 'FAILED', 1: 'SENT', 2: 'DELIVERED', 3: 'READ' };

function parseAck(body) {
  const payload = body?.payload ?? {};
  const id = payload.id ?? payload.messageId ?? null;
  const status = ACK_PARA_STATUS[String(payload.ack)];

  if (!id || !status) return null;
  return { wahaMessageId: typeof id === 'string' ? id : (id._serialized ?? null), status };
}

/**
 * Evento "message.reaction".
 *
 * O WAHA entrega a reacao com o id da mensagem alvo em `reaction.messageId`
 * e o emoji em `reaction.text` - vazio quando a pessoa retirou.
 */
function parseReacao(body) {
  const payload = body?.payload ?? {};
  const r = payload.reaction ?? {};
  const alvo = r.messageId ?? payload.messageId ?? null;
  if (!alvo) return null;

  const autor =
    payload.participant ??
    payload.from ??
    payload._data?.id?.participant?._serialized ??
    null;

  return {
    alvoWahaId: typeof alvo === 'string' ? alvo : (alvo._serialized ?? null),
    emoji: r.text ?? '',
    autorId: typeof autor === 'string' ? autor : null,
    autorNome: payload._data?.notifyName ?? payload.pushName ?? null,
    fromMe: payload.fromMe === true,
  };
}

module.exports = { parseMensagem, parseAck, parseReacao, ehGrupo };
