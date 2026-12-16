const express = require('express');
const bcrypt = require('bcryptjs');
const { one, many } = require('../db/pool');
const { assinar } = require('../auth/jwt');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { bloqueioLogin, registarFalha, limparFalhas } = require('../middleware/rateLimit');

const router = express.Router();

// Nunca devolver password_hash numa resposta.
const CAMPOS_PUBLICOS = 'id, name, email, role, status, active, created_at';

router.post('/login', bloqueioLogin, async (req, res, next) => {
  try {
    const { email, password } = req.body ?? {};
    if (!email || !password) {
      return res.status(400).json({ error: 'informe email e password' });
    }

    const user = await one('SELECT * FROM users WHERE lower(email) = lower($1)', [email]);

    // Mesma resposta pra utilizador inexistente e senha errada - distinguir os
    // dois casos entrega uma lista de e-mails validos a quem tentar adivinhar.
    const senhaOk = user ? await bcrypt.compare(password, user.password_hash) : false;
    if (!user || !senhaOk) {
      registarFalha(req);
      return res.status(401).json({ error: 'credenciais invalidas' });
    }

    // Conta desativada e recusada DEPOIS de conferir a senha, e com mensagem
    // propria: quem errou a senha nao pode descobrir por tentativa que o email
    // existe, mas quem acertou ja provou ser o dono e merece saber por que nao
    // entra - senao abre chamado achando que a senha quebrou.
    if (user.active === false) {
      return res.status(403).json({ error: 'conta desativada - procure um administrador' });
    }

    limparFalhas(req);
    await one(`UPDATE users SET status = 'ONLINE' WHERE id = $1 RETURNING id`, [user.id]);

    res.json({
      token: assinar(user),
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await one(`SELECT ${CAMPOS_PUBLICOS} FROM users WHERE id = $1`, [req.user.id]);
    if (!user) return res.status(401).json({ error: 'nao autenticado' });
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    // O JWT continua valido ate expirar (nao ha lista de revogados); o logout
    // serve pra marcar o atendente como offline na lista dos colegas.
    await one(`UPDATE users SET status = 'OFFLINE' WHERE id = $1 RETURNING id`, [req.user.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.patch('/me/status', requireAuth, async (req, res, next) => {
  try {
    const { status } = req.body ?? {};
    if (!['ONLINE', 'OFFLINE', 'BUSY'].includes(status)) {
      return res.status(400).json({ error: 'status invalido' });
    }
    const user = await one(
      `UPDATE users SET status = $2 WHERE id = $1 RETURNING ${CAMPOS_PUBLICOS}`,
      [req.user.id, status]
    );
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

/** Registo e so por ADMIN: o Hub nao e um servico de auto-inscricao. */
router.post('/register', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { name, email, password, role = 'AGENT' } = req.body ?? {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'informe name, email e password' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'a password precisa de pelo menos 8 caracteres' });
    }
    if (!['ADMIN', 'AGENT'].includes(role)) {
      return res.status(400).json({ error: 'role invalido' });
    }

    const jaExiste = await one('SELECT id FROM users WHERE lower(email) = lower($1)', [email]);
    if (jaExiste) return res.status(409).json({ error: 'ja existe um utilizador com esse email' });

    const user = await one(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, lower($2), $3, $4)
       RETURNING ${CAMPOS_PUBLICOS}`,
      [name, email, await bcrypt.hash(password, 10), role]
    );
    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
});

router.get('/users', requireAuth, async (_req, res, next) => {
  try {
    // Qualquer atendente ve a lista: e o que permite transferir conversa.
    // Inativos vao no fim, ja que sao historico e nao gente a quem passar uma
    // conversa agora.
    res.json({
      users: await many(
        `SELECT ${CAMPOS_PUBLICOS} FROM users ORDER BY active DESC, name`
      ),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * O Hub tem de ficar SEMPRE com pelo menos um ADMIN ativo. Sem esta trava,
 * despromover ou desativar o ultimo administrador deixaria a instalacao sem
 * ninguem que possa criar contas, e a unica saida seria editar o Postgres a
 * mao.
 */
async function sobraOutroAdmin(idIgnorado) {
  const { count } = await one(
    `SELECT COUNT(*)::int AS count
       FROM users
      WHERE role = 'ADMIN' AND active = true AND id <> $1`,
    [idIgnorado]
  );
  return count > 0;
}

/** Editar nome, email, papel e ativacao. */
router.patch('/users/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { name, email, role, active } = req.body ?? {};

    const alvo = await one(`SELECT ${CAMPOS_PUBLICOS} FROM users WHERE id = $1`, [req.params.id]);
    if (!alvo) return res.status(404).json({ error: 'utilizador nao encontrado' });

    if (role !== undefined && !['ADMIN', 'AGENT'].includes(role)) {
      return res.status(400).json({ error: 'role invalido' });
    }
    if (name !== undefined && !String(name).trim()) {
      return res.status(400).json({ error: 'o nome nao pode ficar vazio' });
    }
    if (email !== undefined) {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email))) {
        return res.status(400).json({ error: 'email invalido' });
      }
      const ocupado = await one(
        'SELECT id FROM users WHERE lower(email) = lower($1) AND id <> $2',
        [email, alvo.id]
      );
      if (ocupado) return res.status(409).json({ error: 'ja existe um utilizador com esse email' });
    }

    // Tirar o proprio acesso e quase sempre engano, e o estrago e imediato: a
    // tela recarrega sem os botoes de admin e nao ha como desfazer dali.
    const souEu = alvo.id === req.user.id;
    if (souEu && role === 'AGENT') {
      return res.status(409).json({ error: 'nao da pra remover o seu proprio acesso de administrador' });
    }
    if (souEu && active === false) {
      return res.status(409).json({ error: 'nao da pra desativar a sua propria conta' });
    }

    const deixaDeSerAdminAtivo =
      alvo.role === 'ADMIN' && alvo.active && (role === 'AGENT' || active === false);
    if (deixaDeSerAdminAtivo && !(await sobraOutroAdmin(alvo.id))) {
      return res.status(409).json({
        error: 'este e o ultimo administrador ativo - promova outra pessoa antes',
      });
    }

    const user = await one(
      `UPDATE users
          SET name   = COALESCE($2, name),
              email  = COALESCE(lower($3), email),
              role   = COALESCE($4, role),
              active = COALESCE($5, active)
        WHERE id = $1
        RETURNING ${CAMPOS_PUBLICOS}`,
      [
        alvo.id,
        name === undefined ? null : String(name).trim(),
        email === undefined ? null : email,
        role ?? null,
        active === undefined ? null : Boolean(active),
      ]
    );
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

/**
 * Redefinir senha. O ADMIN define uma nova para qualquer conta (atendente que
 * esqueceu nao fica parado esperando email, que o Hub nem envia); qualquer
 * pessoa pode trocar a PROPRIA, e nesse caso tem de provar a atual.
 */
router.patch('/users/:id/password', requireAuth, async (req, res, next) => {
  try {
    const { password, currentPassword } = req.body ?? {};
    const souEu = req.params.id === req.user.id;

    if (!souEu && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'acao restrita a administradores' });
    }
    if (!password || String(password).length < 8) {
      return res.status(400).json({ error: 'a password precisa de pelo menos 8 caracteres' });
    }

    const alvo = await one('SELECT * FROM users WHERE id = $1', [req.params.id]);
    if (!alvo) return res.status(404).json({ error: 'utilizador nao encontrado' });

    if (souEu) {
      const confere = currentPassword
        ? await bcrypt.compare(currentPassword, alvo.password_hash)
        : false;
      // 403 e nao 401 de proposito: o cliente trata QUALQUER 401 como sessao
      // expirada e faz logout - errar a senha atual deslogaria a pessoa em vez
      // de lhe mostrar o aviso.
      if (!confere) return res.status(403).json({ error: 'a senha atual nao confere' });
    }

    await one(`UPDATE users SET password_hash = $2 WHERE id = $1 RETURNING id`, [
      alvo.id,
      await bcrypt.hash(password, 10),
    ]);
    // O token antigo continua valido ate expirar - nao ha lista de revogados.
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/**
 * Apagar de vez. Desativar e quase sempre a escolha certa (ver o comentario do
 * ALTER TABLE no schema): apagar poe `sender_user_id` e `assigned_user_id` a
 * NULL e o historico perde o autor. Existe para a conta criada com o email
 * errado, que nunca atendeu nada.
 */
router.delete('/users/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    if (req.params.id === req.user.id) {
      return res.status(409).json({ error: 'nao da pra apagar a sua propria conta' });
    }

    const alvo = await one(`SELECT ${CAMPOS_PUBLICOS} FROM users WHERE id = $1`, [req.params.id]);
    if (!alvo) return res.status(404).json({ error: 'utilizador nao encontrado' });

    if (alvo.role === 'ADMIN' && alvo.active && !(await sobraOutroAdmin(alvo.id))) {
      return res.status(409).json({
        error: 'este e o ultimo administrador ativo - promova outra pessoa antes',
      });
    }

    await one('DELETE FROM users WHERE id = $1 RETURNING id', [alvo.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
