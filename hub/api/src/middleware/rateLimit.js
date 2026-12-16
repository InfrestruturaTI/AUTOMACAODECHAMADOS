/**
 * Limitador de tentativas de login, em memoria (sem dependencia nova).
 *
 * Existe por causa do acesso remoto: com a API atras de um tunel, o /login
 * fica alcancavel pela internet, e sem isto da pra tentar senhas a vontade.
 *
 * Conta por CONTA, nao por IP. Dois motivos:
 *
 *  1. Atras do encaminhamento de portas do Docker, todos os clientes chegam
 *     com o mesmo IP do gateway. Limitar por IP seria limitar o escritorio
 *     inteiro de uma vez - e bastaria um atacante para trancar toda a gente
 *     fora (foi exatamente o que aconteceu ao testar).
 *  2. Travar a conta alvo e o que de facto trava o ataque.
 *
 * Em memoria basta porque ha uma instancia so; com duas, isto passa a contar
 * por processo e tem de ir para o banco.
 */
const JANELA_MS = 10 * 60 * 1000;
const MAX_FALHAS = 10;
const LIMITE_REGISTOS = 5000;

const falhas = new Map();

function chaveDe(req) {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  return email || `ip:${req.ip ?? 'desconhecido'}`;
}

function limpar(agora) {
  for (const [chave, registo] of falhas) {
    if (agora > registo.expiraEm) falhas.delete(chave);
  }
}

/** Barra o pedido se a conta ja estourou o limite. Nao conta nada. */
function bloqueioLogin(req, res, next) {
  const agora = Date.now();
  if (falhas.size > LIMITE_REGISTOS) limpar(agora);

  const registo = falhas.get(chaveDe(req));
  if (!registo || agora > registo.expiraEm || registo.contagem < MAX_FALHAS) {
    return next();
  }

  const segundos = Math.ceil((registo.expiraEm - agora) / 1000);
  res.setHeader('Retry-After', segundos);
  console.warn(`[rate-limit] conta bloqueada: ${chaveDe(req)}`);
  return res.status(429).json({
    error: `Muitas tentativas falhadas. Tente de novo em ${Math.ceil(segundos / 60)} min.`,
  });
}

/** So a senha ERRADA conta - acertar nunca aproxima ninguem do bloqueio. */
function registarFalha(req) {
  const agora = Date.now();
  const chave = chaveDe(req);
  const registo = falhas.get(chave);

  if (!registo || agora > registo.expiraEm) {
    falhas.set(chave, { contagem: 1, expiraEm: agora + JANELA_MS });
    return;
  }
  registo.contagem += 1;
}

function limparFalhas(req) {
  falhas.delete(chaveDe(req));
}

module.exports = { bloqueioLogin, registarFalha, limparFalhas };
