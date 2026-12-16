import { apiPadrao } from '../lib/plataforma'; /**
 * Cliente REST. O endereco da API e o token vem do armazenamento e sao
 * injetados aqui por `configurar` - nenhum componente monta URL a mao.
 */
let estado = { baseUrl: apiPadrao(), token: null };

export function configurar(parcial) {
  estado = { ...estado, ...parcial };
}

export class UnauthorizedError extends Error {
  constructor() {
    super('sessao expirada');
    this.name = 'UnauthorizedError';
  }
}

async function request(caminho, { method = 'GET', body, isForm = false } = {}) {
  const headers = {};
  if (estado.token) headers.Authorization = `Bearer ${estado.token}`;
  if (body && !isForm) headers['Content-Type'] = 'application/json';
  let resposta;
  try {
    resposta = await fetch(`${estado.baseUrl.replace(/\/$/, '')}${caminho}`, {
      method,
      headers,
      body: isForm ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    // fetch so rejeita em falha de rede - o endereco errado cai aqui, e e o
    // erro mais comum na primeira configuracao.
    throw new Error('Nao foi possivel falar com a API. Confira o endereco nas definicoes.');
  }

  if (resposta.status === 401) throw new UnauthorizedError();

  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    // O codigo e os dados vao juntos no erro: quem chama precisa de distinguir
    // "ja tem atendente" (409, que se resolve perguntando) de uma falha
    // qualquer, e o corpo traz o ticket atualizado nesse caso.
    const erro = new Error(dados.error ?? `erro ${resposta.status}`);
    erro.status = resposta.status;
    erro.dados = dados;
    throw erro;
  }
  return dados;
}

export const api = {
  login: (email, password) =>
    request('/api/auth/login', { method: 'POST', body: { email, password } }),
  me: () => request('/api/auth/me'),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  definirStatus: (status) => request('/api/auth/me/status', { method: 'PATCH', body: { status } }),
  usuários: () => request('/api/auth/users'),
  /** `campos` aceita name, email, role e active - manda só o que mudou. */
  editarUtilizador: (id, campos) =>
    request(`/api/auth/users/${id}`, { method: 'PATCH', body: campos }),
  /** Sem `currentPassword` só funciona para ADMIN a redefinir a conta de outra pessoa. */
  definirSenha: (id, password, currentPassword = undefined) =>
    request(`/api/auth/users/${id}/password`, {
      method: 'PATCH',
      body: currentPassword ? { password, currentPassword } : { password },
    }),
  apagarUtilizador: (id) => request(`/api/auth/users/${id}`, { method: 'DELETE' }),

  certificados: () => request('/api/certificados'),
  resumoCertificados: () => request('/api/certificados/summary'),
  criarCertificado: (body) => request('/api/certificados', { method: 'POST', body }),
  editarCertificado: (id, campos) =>
    request(`/api/certificados/${id}`, { method: 'PATCH', body: campos }),
  apagarCertificado: (id) => request(`/api/certificados/${id}`, { method: 'DELETE' }),
  tickets: ({ status, assigned, tipo, arquivadas, historico, naoLidas, q } = {}) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (status) params.set('status', status);
    if (assigned) params.set('assigned', assigned);
    if (tipo) params.set('tipo', tipo);
    if (arquivadas) params.set('arquivadas', arquivadas);
    if (historico) params.set('historico', 'true');
    if (naoLidas) params.set('naoLidas', 'true');
    const qs = params.toString();
    return request(`/api/tickets${qs ? `?${qs}` : ''}`);
  },
  contadores: () => request('/api/tickets/counters'),
  /** `antes` = created_at da mensagem mais antiga que já se tem (sobe no histórico). */
  mensagens: (ticketId, { antes = null, limite = null } = {}) => {
    const params = new URLSearchParams();
    if (antes) params.set('before', antes);
    if (limite) params.set('limit', String(limite));
    const qs = params.toString();
    return request(`/api/tickets/${ticketId}/messages${qs ? `?${qs}` : ''}`);
  },
  ticket: (ticketId) => request(`/api/tickets/${ticketId}`),
  /** Quem já falou na conversa, pelo histórico todo - ver as menções. */
  participantes: (ticketId) => request(`/api/tickets/${ticketId}/participants`),
  enviar: (ticketId, payload) =>
    request(`/api/tickets/${ticketId}/messages`, { method: 'POST', body: payload }),
  assumir: (ticketId, body = {}) =>
    request(`/api/tickets/${ticketId}/assign`, { method: 'POST', body }),
  fechar: (ticketId) => request(`/api/tickets/${ticketId}/close`, { method: 'POST' }),
  reabrir: (ticketId) => request(`/api/tickets/${ticketId}/reopen`, { method: 'POST' }),
  marcarLido: (ticketId) => request(`/api/tickets/${ticketId}/read`, { method: 'POST' }),
  marcarNaoLido: (ticketId) => request(`/api/tickets/${ticketId}/unread`, { method: 'POST' }),
  fixar: (ticketId, fixar) =>
    request(`/api/tickets/${ticketId}/pin`, { method: 'POST', body: { fixar } }),
  arquivar: (ticketId, arquivar) =>
    request(`/api/tickets/${ticketId}/archive`, { method: 'POST', body: { arquivar } }),
  silenciar: (ticketId, silenciar) =>
    request(`/api/tickets/${ticketId}/mute`, { method: 'POST', body: { silenciar } }),
  reagir: (ticketId, messageId, emoji) =>
    request(`/api/tickets/${ticketId}/messages/${messageId}/reaction`, {
      method: 'POST',
      body: { emoji },
    }),
  nota: (ticketId, content) =>
    request(`/api/tickets/${ticketId}/notes`, { method: 'POST', body: { content } }),
  /** Agenda de eventos. Sem filtros traz de hoje em diante. */
  eventos: ({ unidade = null, de = null, ate = null, passados = false } = {}) => {
    const params = new URLSearchParams();
    if (unidade) params.set('unidade', unidade);
    if (de) params.set('de', de);
    if (ate) params.set('ate', ate);
    if (passados) params.set('passados', 'true');
    const qs = params.toString();
    return request(`/api/events${qs ? `?${qs}` : ''}`);
  },
  resumoEventos: () => request('/api/events/summary'),
  unidadesEventos: () => request('/api/events/units'),
  espacosEventos: (unidade = null) =>
    request(`/api/events/spaces${unidade ? `?unidade=${encodeURIComponent(unidade)}` : ''}`),
  criarEvento: (body) => request('/api/events', { method: 'POST', body }),
  atualizarEvento: (id, body) => request(`/api/events/${id}`, { method: 'PATCH', body }),
  criarUtilizador: (body) => request('/api/auth/register', { method: 'POST', body }),
  contactos: (q = '') => request(`/api/contacts?q=${encodeURIComponent(q)}&limit=20`),
  /** Abre conversa com quem ainda nao escreveu. Um dos dois campos basta. */
  iniciarConversa: ({ contactId = null, phone = null }) =>
    request('/api/tickets/start', { method: 'POST', body: { contactId, phone } }),
  atualizarContacto: (id, body) => request(`/api/contacts/${id}`, { method: 'PATCH', body }),
  sincronizarGrupos: () => request('/api/contacts/sync-groups', { method: 'POST' }),
  subirArquivo: (arquivo) => {
    const form = new FormData();
    form.append('file', arquivo);
    return request('/api/media', { method: 'POST', body: form, isForm: true });
  },
};

/**
 * Monta o endereco de uma imagem/audio para mostrar no ecra.
 *
 * So aceita caminhos nossos ("/media/xxx.jpg"); o resto devolve null, que a
 * interface mostra como "Anexo indisponivel".
 *
 * Mensagens antigas salvaram o endereco do WAHA ("http://localhost:3000/..."),
 * que nao existe para quem abre o painel. Pior: numa pagina HTTPS o navegador
 * bloqueia por Mixed Content e enche a consola de erro. Nem vale tentar - o
 * arquivo ja nem existe mais do lado do WAHA.
 */
export function urlDeMedia(caminho) {
  if (typeof caminho !== 'string' || !caminho.startsWith('/media/')) return null;
  return `${estado.baseUrl.replace(/\/$/, '')}${caminho}`;
}
