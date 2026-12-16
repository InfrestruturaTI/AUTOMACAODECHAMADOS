const express = require('express');
const { one, many } = require('../db/pool');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

/**
 * Certificados digitais A1 das lojas.
 *
 * O que importa aqui e uma coisa so: quantos dias faltam. Por isso `dias` vem
 * calculado no PostgreSQL e nao no navegador - o relogio do servidor e o
 * mesmo para todos, e um painel aberto desde ontem continuaria a dizer "faltam
 * 3 dias" para sempre se a conta fosse feita no cliente.
 */
const CAMPOS = `
  id, sigla, loja, cnpj, expires_at, observacao,
  (expires_at - CURRENT_DATE)::int AS dias
`;

function validar({ sigla, expires_at, cnpj }, { exigirTudo }) {
  if (exigirTudo || sigla !== undefined) {
    if (!String(sigla ?? '').trim()) return 'informe a sigla da loja';
  }
  if (exigirTudo || expires_at !== undefined) {
    // `new Date('bananas')` da Invalid Date em vez de erro - sem esta
    // verificacao o Postgres recebia null e guardava uma linha sem data.
    if (!expires_at || Number.isNaN(new Date(expires_at).getTime())) {
      return 'informe uma data de vencimento valida';
    }
  }
  if (cnpj !== undefined && cnpj && String(cnpj).replace(/\D/g, '').length !== 14) {
    return 'o CNPJ precisa de 14 digitos';
  }
  return null;
}

/** Mais urgente primeiro: o vencido e o que vence amanha e que movem alguem. */
router.get('/', async (_req, res, next) => {
  try {
    res.json({
      certificados: await many(`SELECT ${CAMPOS} FROM certificates ORDER BY expires_at, sigla`),
    });
  } catch (err) {
    next(err);
  }
});

/** Contadores para o emblema da navegacao. */
router.get('/summary', async (_req, res, next) => {
  try {
    const resumo = await one(`
      SELECT
        COUNT(*)::int                                                              AS total,
        COUNT(*) FILTER (WHERE expires_at <  CURRENT_DATE)::int                    AS vencidos,
        COUNT(*) FILTER (WHERE expires_at >= CURRENT_DATE
                           AND expires_at <= CURRENT_DATE + 30)::int               AS vencendo
      FROM certificates
    `);
    res.json({ resumo });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAdmin, async (req, res, next) => {
  try {
    const { sigla, loja = null, cnpj = null, expires_at, observacao = null } = req.body ?? {};
    const erro = validar(req.body ?? {}, { exigirTudo: true });
    if (erro) return res.status(400).json({ error: erro });

    const jaExiste = await one('SELECT id FROM certificates WHERE upper(sigla) = upper($1)', [sigla]);
    if (jaExiste) return res.status(409).json({ error: 'ja existe um certificado com essa sigla' });

    const certificado = await one(
      `INSERT INTO certificates (sigla, loja, cnpj, expires_at, observacao)
       VALUES (upper($1), $2, $3, $4, $5)
       RETURNING ${CAMPOS}`,
      [String(sigla).trim(), loja, cnpj, expires_at, observacao]
    );
    res.status(201).json({ certificado });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireAdmin, async (req, res, next) => {
  try {
    const { sigla, loja, cnpj, expires_at, observacao } = req.body ?? {};
    const erro = validar(req.body ?? {}, { exigirTudo: false });
    if (erro) return res.status(400).json({ error: erro });

    const alvo = await one('SELECT id FROM certificates WHERE id = $1', [req.params.id]);
    if (!alvo) return res.status(404).json({ error: 'certificado nao encontrado' });

    if (sigla !== undefined) {
      const ocupada = await one(
        'SELECT id FROM certificates WHERE upper(sigla) = upper($1) AND id <> $2',
        [sigla, alvo.id]
      );
      if (ocupada) return res.status(409).json({ error: 'ja existe um certificado com essa sigla' });
    }

    const certificado = await one(
      `UPDATE certificates
          SET sigla      = COALESCE(upper($2), sigla),
              loja       = COALESCE($3, loja),
              cnpj       = COALESCE($4, cnpj),
              expires_at = COALESCE($5, expires_at),
              observacao = COALESCE($6, observacao)
        WHERE id = $1
        RETURNING ${CAMPOS}`,
      [
        alvo.id,
        sigla === undefined ? null : String(sigla).trim(),
        loja ?? null,
        cnpj ?? null,
        expires_at ?? null,
        observacao ?? null,
      ]
    );
    res.json({ certificado });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const apagado = await one('DELETE FROM certificates WHERE id = $1 RETURNING id', [
      req.params.id,
    ]);
    if (!apagado) return res.status(404).json({ error: 'certificado nao encontrado' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
