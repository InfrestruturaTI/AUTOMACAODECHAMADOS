const BASE = '/api';

/** Erro de sessao expirada/ausente - o App usa isso pra voltar pra tela de login. */
export class UnauthorizedError extends Error {
  constructor() {
    super('Sessao expirada');
    this.name = 'UnauthorizedError';
  }
}

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, { credentials: 'same-origin', ...options });
  if (res.status === 401) throw new UnauthorizedError();
  return res;
}

export async function getMe() {
  const res = await request('/me');
  if (!res.ok) throw new Error('Falha ao verificar a sessao');
  return res.json();
}

/** Retorna { ok } ou { ok: false, error } - senha errada nao e excecao aqui. */
export async function login(password) {
  const res = await fetch(`${BASE}/login`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });

  if (res.ok) return { ok: true };

  const data = await res.json().catch(() => ({}));
  return { ok: false, error: data.error || 'Nao foi possivel entrar' };
}

export async function logout() {
  await fetch(`${BASE}/logout`, { method: 'POST', credentials: 'same-origin' });
}

export async function getStatus() {
  const res = await request('/status');
  if (!res.ok) throw new Error('Falha ao buscar status do sistema');
  return res.json();
}

export async function setStatus(partial) {
  const res = await request('/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(partial),
  });
  if (!res.ok) throw new Error('Falha ao atualizar status do sistema');
  return res.json();
}

export async function getCalls(limit = 150) {
  const res = await request(`/calls?limit=${limit}`);
  if (!res.ok) throw new Error('Falha ao buscar chamadas');
  return res.json();
}

/** Usuarios que podem ser marcados como responsaveis (vem do sistema de chamados). */
export async function getUsers() {
  const res = await request('/users');
  if (!res.ok) throw new Error('Falha ao buscar os usuarios');
  return res.json();
}

export async function getChamadosAbertos() {
  const res = await request('/chamados/abertos');
  if (!res.ok) throw new Error('Falha ao buscar os chamados abertos');
  return res.json();
}

/** Rascunho de resolucao sugerido pela IA pra um chamado - precisa de aprovacao antes de usar. */
export async function sugerirMotivo(ticketNumber) {
  const res = await request(`/chamados/${ticketNumber}/sugerir-motivo`, { method: 'POST' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Falha ao pedir sugestao da IA');
  return data;
}

/**
 * Finaliza todos os chamados abertos distribuindo entre os responsaveis.
 * `motivos` e obrigatorio: objeto { [ticket_number]: texto } com o motivo que
 * o operador escreveu pra cada chamado - o backend recusa o lote se faltar
 * algum. Retorna { total, fechados[], falhas[] } - erro de um chamado nao
 * derruba os outros, por isso o resumo vem detalhado.
 */
export async function finalizarChamados(responsaveis, motivos) {
  const res = await request('/chamados/finalizar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ responsaveis, motivos }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Falha ao finalizar os chamados');
  return data;
}

/** Grupos que vao receber o disparo + texto padrao. */
export async function getBroadcast() {
  const res = await request('/broadcast');
  if (!res.ok) throw new Error('Falha ao carregar os grupos');
  return res.json();
}

/** Manda a mensagem so pra um numero, pra conferir o texto antes do disparo. */
export async function enviarTeste(numero, mensagem) {
  const res = await request('/broadcast/teste', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ numero, mensagem }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Falha ao enviar o teste');
  return data;
}

/** Dispara a mensagem nos grupos marcados. Retorna { total, enviados[], falhas[] }. */
export async function enviarBroadcast(mensagem, grupos = null) {
  const res = await request('/broadcast', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mensagem, grupos }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Falha ao enviar a mensagem');
  return data;
}

/* -------------------- extracao de periodo (tarefa longa) ------------------ */

export async function getPeriodo() {
  const res = await request('/tablets/periodo');
  if (!res.ok) throw new Error('Falha ao consultar a extracao de periodo');
  return res.json();
}

export async function iniciarPeriodo(de, ate) {
  const res = await request('/tablets/periodo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ de, ate }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Falha ao iniciar a extracao');
  return data;
}

/** Para a varredura em andamento. */
export async function cancelarPeriodo() {
  const res = await request('/tablets/periodo', { method: 'DELETE' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Falha ao cancelar');
  return data;
}

/** Baixa a planilha do periodo ja extraido. */
export function baixarPlanilhaPeriodo() {
  window.location.href = '/api/tablets/periodo/planilha';
}

/* ------------------------------- envio avulso ----------------------------- */

/** Todos os grupos da sessao, pra escolher no modal de "Enviar mensagem". */
export async function getGruposMensagem() {
  const res = await request('/mensagem');
  if (!res.ok) throw new Error('Falha ao carregar os grupos do WhatsApp');
  return res.json();
}

/** Manda a mensagem avulsa nos grupos marcados. */
export async function enviarMensagem(mensagem, grupos) {
  const res = await request('/mensagem', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mensagem, grupos }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Falha ao enviar a mensagem');
  return data;
}

/* --------------------------- abertura/encerramento ------------------------ */

/** Textos e destinos do plantao. tipo = 'abrir' | 'encerrar'. */
export async function getPlantao(tipo) {
  const res = await request(`/plantao/${tipo}`);
  if (!res.ok) throw new Error('Falha ao carregar as mensagens do plantao');
  return res.json();
}

export async function enviarPlantaoTeste(numero, mensagem) {
  const res = await request('/plantao/teste', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ numero, mensagem }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Falha ao enviar o teste');
  return data;
}

/** Dispara os blocos marcados. Retorna { total, enviados, porBloco[], falhas[] }. */
export async function dispararPlantao(blocos) {
  const res = await request('/plantao/disparar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ blocos }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Falha ao disparar as mensagens');
  return data;
}

/* ------------------------------ contagem de tablets ----------------------- */

/** Lembrete salvo + grupos de loja + a ultima contagem extraida. */
export async function getTablets() {
  const res = await request('/tablets');
  if (!res.ok) throw new Error('Falha ao carregar a contagem de tablets');
  return res.json();
}

/** Salva o texto do lembrete sem disparar nada. */
export async function salvarLembreteTablets(lembrete) {
  const res = await request('/tablets/lembrete', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lembrete }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Falha ao salvar o lembrete');
  return data;
}

export async function enviarLembreteTeste(numero, lembrete) {
  const res = await request('/tablets/lembrete/teste', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ numero, lembrete }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Falha ao enviar o teste');
  return data;
}

/** Dispara o lembrete nos grupos marcados. Retorna { total, enviados[], falhas[] }. */
export async function enviarLembreteTablets(lembrete, grupos = null) {
  const res = await request('/tablets/lembrete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lembrete, grupos }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Falha ao enviar o lembrete');
  return data;
}

/** Varre os grupos e devolve a contagem por loja. Leva ~30s. */
export async function extrairContagemTablets(dias = 1) {
  const res = await request('/tablets/extrair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dias }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Falha ao extrair a contagem');
  return data;
}

export function subscribeToStream({ onCall, onStatus, onOpen, onError }) {
  const source = new EventSource(`${BASE}/calls/stream`);
  source.addEventListener('call', (e) => onCall?.(JSON.parse(e.data)));
  source.addEventListener('status', (e) => onStatus?.(JSON.parse(e.data)));
  source.onopen = () => onOpen?.();
  source.onerror = (e) => onError?.(e);
  return () => source.close();
}
