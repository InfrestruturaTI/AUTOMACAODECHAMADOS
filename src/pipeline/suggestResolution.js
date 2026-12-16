const { groqJson } = require('../ai/groqJson');
const { tipoDoChamado, tituloLimpo, separarObservacao } = require('../ticketing/solutionPicker');
const { getGroupIdForClient } = require('../config/storeMapping');
const { fetchMessages } = require('../waha/wahaClient');
const config = require('../config');

const SUGESTAO_MAX_CHARS = 220;

// Pausa/despausa tem resolucao sempre igual (a propria automacao que agiu) -
// nao faz sentido gastar uma chamada de IA pra "sugerir" o que ja se sabe.
const SOLUCAO_PAUSA = 'Bloqueio/desbloqueio de item realizado conforme solicitado pela loja.';

// Quanto da conversa do grupo entra no prompt. Comeca um pouco ANTES do
// chamado (a reclamacao as vezes vem numa mensagem e o @mention que abre o
// chamado em outra, logo depois) e vai ate o fim da janela de SLA - depois
// disso e dia seguinte, outro assunto, risco maior de pegar conversa errada
// que ajuda.
const JANELA_ANTES_S = 5 * 60;
const MAX_MENSAGENS = 15;
const MENSAGEM_MAX_CHARS = 220;

const SYSTEM_PROMPT = `Voce ajuda o atendente de TI de uma rede de restaurantes/bares a RASCUNHAR a resolucao de um chamado de suporte, a partir do problema relatado pela loja e, quando disponivel, da conversa real do grupo de WhatsApp daquela loja.

Isto e APENAS UM RASCUNHO: um atendente humano vai revisar, editar se precisar, e so entao aprovar antes de qualquer coisa ser gravada. NUNCA escreva como se fosse fato confirmado algo que voce nao pode saber (numero de serie, peca trocada, nome de tecnico, hora exata, etc.) a nao ser que esteja explicito no relato ou na conversa - nesses casos prefira uma frase generica e plausivel pro tipo de problema (ex.: "Equipe reiniciou o equipamento e validou o funcionamento com a loja.").

A conversa do grupo, quando vier, e a MELHOR fonte: se ela mostrar o que a loja ja tentou, o que funcionou, ou uma confirmacao de que o problema foi resolvido, use isso pra deixar a sugestao mais especifica e correta em vez de generica. Cuidado: o mesmo grupo pode atender MAIS DE UMA loja/assunto ao mesmo tempo - ignore trechos da conversa que claramente nao tem relacao com o problema relatado.

Escreva 1 frase curta (ate 200 caracteres), em portugues, descrevendo uma resolucao plausivel pra esse problema.

Responda SOMENTE com JSON: {"sugestao": "<texto>"}`;

// A @mencao (ao bot ou a qualquer pessoa) chega como texto cru "@<numero-ou-lid>"
// (10 a 20 digitos) tanto nas mensagens do grupo quanto no `observations` do
// proprio chamado (o `pedido` e a mensagem da loja copiada crua quando a
// automacao abriu o chamado - ver solutionPicker.separarObservacao). Sem tirar
// isso de QUALQUER fonte que vira contexto, a IA ja confundiu um desses
// numeros com numero de venda numa mensagem real ("...essa é venda que
// precisa ser cancelada" virou "cancelou a venda 31474124345362"). Mesmo
// tratamento que ticketService.buildTitle ja da ao titulo do chamado.
function semMencao(texto) {
  return (texto ?? '').replace(/@\d{5,20}/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Le a conversa real do grupo da loja ao redor do chamado, pra dar mais
 * contexto a sugestao do que so o titulo/descricao.
 *
 * Nunca lanca: sem grupo mapeado, sessao do WhatsApp fora do ar, ou qualquer
 * outro erro, a sugestao segue so com titulo/observations - menos precisa,
 * mas a IA aqui e so rascunho revisado por gente (ver suggestResolutionText),
 * entao degradar em vez de falhar e a escolha certa.
 */
async function lerConversaDoGrupo(ticket) {
  const groupId = getGroupIdForClient(ticket.client_id);
  if (!groupId) return null;

  const criadoEm = Math.floor(new Date(ticket.created_at).getTime() / 1000);
  if (!Number.isFinite(criadoEm)) return null;

  const janelaMs = config.supabase.slaHours * 60 * 60;
  const agora = Math.floor(Date.now() / 1000);

  try {
    const mensagens = await fetchMessages(groupId, {
      desde: criadoEm - JANELA_ANTES_S,
      ate: Math.min(criadoEm + janelaMs, agora),
      limit: 200,
    });

    const relevantes = mensagens
      .filter((m) => !m.fromMe && semMencao(m.body ?? ''))
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(-MAX_MENSAGENS);

    if (relevantes.length === 0) return null;

    return relevantes
      .map((m) => {
        const autor = m._data?.notifyName ?? m.author ?? m.participant ?? 'loja';
        const texto = semMencao(m.body).slice(0, MENSAGEM_MAX_CHARS);
        return `${autor}: ${texto}`;
      })
      .join('\n');
  } catch (err) {
    console.warn('[sugestao:whatsapp-erro]', err.response?.data ?? err.message);
    return null;
  }
}

/**
 * Pede pra IA um RASCUNHO de texto de resolucao pra um chamado - nunca a
 * decisao final. Quem usa isto (ver rota /chamados/:ticketNumber/sugerir-motivo)
 * exige aprovacao explicita do atendente antes de qualquer coisa ir pro campo
 * que fecha o chamado (ver FinalizarModal.jsx), exatamente pela razao que
 * pickSolution (solutionPicker.js) ja documentava: chute nesse campo e caro
 * porque a diretoria le. Aprovacao humana + atribuicao de quem aprovou e o que
 * torna aceitavel usar IA aqui.
 *
 * Lanca em caso de erro de rede/API da Groq - a rota decide como avisar o
 * painel. A leitura do WhatsApp (lerConversaDoGrupo) NAO lanca: falha nela so
 * tira contexto extra, nao derruba a sugestao.
 */
async function suggestResolutionText(ticket) {
  const tipo = tipoDoChamado(ticket.description);
  if (tipo === 'PAUSA_MATERIAL' || tipo === 'DESPAUSA_MATERIAL') {
    return SOLUCAO_PAUSA;
  }

  const titulo = tituloLimpo(ticket.description);
  const { pedido, nota } = separarObservacao(ticket.observations);
  const pedidoLimpo = semMencao(pedido);
  const notaLimpa = semMencao(nota);
  const conversa = await lerConversaDoGrupo(ticket);

  const contexto = [
    pedidoLimpo ? `Pedido original da loja: ${pedidoLimpo}` : null,
    notaLimpa ? `Anotacao de quem atendeu ate agora: ${notaLimpa}` : null,
    conversa ? `Conversa do grupo da loja (mensagens reais, mais recente por ultimo):\n${conversa}` : null,
  ]
    .filter(Boolean)
    .join('\n\n');

  const parsed = await groqJson({
    system: SYSTEM_PROMPT,
    user: `Problema relatado: ${titulo}${contexto ? `\n\n${contexto}` : ''}`,
    label: 'sugestao-resolucao',
  });

  const texto = String(parsed?.sugestao ?? '').trim();
  if (!texto) throw new Error('IA nao devolveu sugestao');

  return texto.length > SUGESTAO_MAX_CHARS ? `${texto.slice(0, SUGESTAO_MAX_CHARS - 1)}…` : texto;
}

module.exports = { suggestResolutionText };
