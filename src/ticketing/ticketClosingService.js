const axios = require('axios');
const config = require('../config');
const { getAccessToken } = require('./supabaseAuth');
const { pickSolution, tipoDoChamado, tituloLimpo, separarObservacao } = require('./solutionPicker');
const { resolveReasonId } = require('./ticketService');

const client = axios.create({
  baseURL: config.supabase.url,
  timeout: config.supabase.timeoutMs,
});

// A conta de servico da automacao aparece em profiles como um "usuario"
// qualquer, mas nao e gente - nao faz sentido oferecer ela como responsavel.
const NAO_ATRIBUIVEL = new Set(['automacao chamados']);

async function authHeaders() {
  const accessToken = await getAccessToken();
  return {
    apikey: config.supabase.anonKey,
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };
}

/** Usuarios ativos que podem ser escolhidos como responsaveis no painel. */
async function listUsers() {
  const headers = await authHeaders();
  const { data } = await client.get('/rest/v1/profiles?select=user_id,full_name&is_active=eq.true&order=full_name', {
    headers,
  });

  return (data ?? [])
    .filter((p) => p.user_id && p.full_name && !NAO_ATRIBUIVEL.has(p.full_name.trim().toLowerCase()))
    .map((p) => ({ id: p.user_id, name: p.full_name }));
}

/** Chamados que ainda estao com status "aberto". */
async function listOpenTickets() {
  const headers = await authHeaders();
  const { data } = await client.get(
    '/rest/v1/tickets?select=id,ticket_number,description,observations,created_at,assigned_to,reason_id,solution_id,client_id,clients(name)' +
      '&status=eq.aberto&order=created_at.asc',
    { headers }
  );
  return data ?? [];
}

/**
 * Preenche os campos que o chamado deveria ter ao ser finalizado e que ainda
 * estao em branco: responsavel, motivo e solucao.
 *
 * Motivo e solucao so sao gravados se estiverem VAZIOS - se alguem do time ja
 * escolheu na mao, a escolha da pessoa manda. Responsavel e sempre gravado
 * (e a distribuicao pedida no painel).
 */
async function fillTicketFields({ ticket, responsavelId, reasonId, solutionId }) {
  const headers = await authHeaders();
  const patch = { assigned_to: responsavelId };

  if (!ticket.reason_id && reasonId) patch.reason_id = reasonId;
  if (!ticket.solution_id && solutionId) patch.solution_id = solutionId;

  await client.patch(`/rest/v1/tickets?id=eq.${ticket.id}`, patch, {
    headers: { ...headers, Prefer: 'return=minimal' },
  });
}

/**
 * Descobre o motivo do chamado quando ele foi aberto sem nenhum - as guardas de
 * ticketService.resolveReasonId deixam `reason_id` nulo de proposito quando a
 * IA esta fora do ar ou a descricao e vaga, e no fechamento da pra tentar de
 * novo. Sem motivo nao ha historico de solucao pra consultar tambem.
 *
 * So ESCOLHE entre os motivos existentes (`criarSeFaltar: false`) - o
 * fechamento nao cadastra nada no catalogo.
 */
async function resolveMissingReason(ticket) {
  if (ticket.reason_id) return ticket.reason_id;

  const { pedido, nota } = separarObservacao(ticket.observations);
  try {
    return await resolveReasonId(
      tipoDoChamado(ticket.description),
      tituloLimpo(ticket.description),
      pedido ?? nota,
      { criarSeFaltar: false }
    );
  } catch (err) {
    console.error('[chamados:motivo-erro]', err.response?.data ?? err.message);
    return null;
  }
}

/**
 * Finaliza um chamado pelo endpoint oficial.
 *
 * `resolucao` chega sempre preenchida agora: e o motivo que o operador
 * responsavel pelo chamado escreveu no painel antes de finalizar (ver
 * finalizeOpenTickets, que recusa o lote inteiro se faltar texto em algum).
 * Esse texto sobrescreve o descritivo (campo observations) - a automacao so
 * marca responsavel e solucao, escolhidos entre os JA cadastrados.
 *
 * A versao anterior mandava um texto generico com a mensagem da loja colada
 * embaixo ("--- anotacao anterior ---"), e era isso que fazia o campo da SOLUCAO
 * terminar com a RECLAMACAO do cliente dentro dele.
 */
async function closeTicket({ ticket, responsavelId, resolucao }) {
  const headers = await authHeaders();

  // O motivo vem primeiro: e ele que da acesso ao historico de "qual solucao o
  // time usa nesse tipo de problema" (ver solutionsCache.getSolutionsByReason).
  const reasonId = await resolveMissingReason(ticket);
  const { solutionId, origem } = await pickSolution({ ...ticket, reason_id: reasonId });

  // Responsavel/motivo/solucao vao ANTES do fechamento: se o POST falhar no
  // meio, e melhor o chamado ficar aberto e ja classificado do que finalizado
  // sem responsavel.
  await fillTicketFields({ ticket, responsavelId, reasonId, solutionId });

  const body = { ticket_id: ticket.id, usuario_id_sistema_externo: responsavelId, resolucao_texto: resolucao };

  const { data } = await client.post('/functions/v1/fechar-chamado', body, { headers });

  return { data, solutionId, reasonId, origem: 'painel' };
}

/**
 * Finaliza TODOS os chamados abertos, dividindo entre os responsaveis
 * escolhidos no painel (round-robin: com 2 selecionados, um leva os pares e o
 * outro os impares). Isso automatiza o que o time vinha fazendo na mao - varios
 * chamados finalizados segundos um do outro.
 *
 * `motivos` e OBRIGATORIO: um texto por chamado (chave = ticket_number),
 * escrito pelo operador que esta assumindo a responsabilidade daquele chamado
 * especifico - nao e um texto unico pro lote inteiro. Falta o motivo de
 * qualquer chamado aberto e a funcao recusa o lote inteiro ANTES de fechar o
 * primeiro: closeTicket por closeTicket deixaria uns chamados finalizados com
 * motivo e outros sem, e so apareceria no meio do lote.
 *
 * Um chamado por vez, de proposito - a escolha da solucao passa pela Groq e o
 * tier gratuito e por tokens/minuto.
 *
 * Um chamado que falha nao derruba os outros: segue e reporta no resumo.
 */
async function finalizeOpenTickets({ responsaveis, motivos }) {
  if (!Array.isArray(responsaveis) || responsaveis.length === 0) {
    throw new Error('Nenhum responsavel selecionado.');
  }

  const abertos = await listOpenTickets();

  const faltando = abertos.filter((t) => !String(motivos?.[t.ticket_number] ?? '').trim());
  if (faltando.length > 0) {
    const err = new Error(
      `Informe o motivo de todos os chamados antes de finalizar (faltando: #${faltando
        .map((t) => t.ticket_number)
        .join(', #')}).`
    );
    err.codigo = 'motivo-faltando';
    throw err;
  }

  const resultado = { total: abertos.length, fechados: [], falhas: [] };

  for (let i = 0; i < abertos.length; i += 1) {
    const ticket = abertos[i];
    const responsavelId = responsaveis[i % responsaveis.length];
    const resolucao = String(motivos[ticket.ticket_number]).trim();

    try {
      const { solutionId, origem } = await closeTicket({ ticket, responsavelId, resolucao });
      resultado.fechados.push({ ticket_number: ticket.ticket_number, responsavelId, solutionId, origem });
      console.log(`[chamados:finalizado] #${ticket.ticket_number} -> ${responsavelId} (solucao: ${origem})`);
    } catch (err) {
      const erro = err.response?.data ?? err.message;
      console.error(`[chamados:falha-ao-finalizar] #${ticket.ticket_number}`, erro);
      resultado.falhas.push({
        ticket_number: ticket.ticket_number,
        erro: typeof erro === 'string' ? erro : JSON.stringify(erro),
      });
    }
  }

  return resultado;
}

module.exports = { listUsers, listOpenTickets, finalizeOpenTickets };
