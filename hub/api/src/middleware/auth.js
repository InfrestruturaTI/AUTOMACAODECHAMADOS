const { verificar, doHeader } = require('../auth/jwt');

function requireAuth(req, res, next) {
  const payload = verificar(doHeader(req));
  if (!payload) return res.status(401).json({ error: 'nao autenticado' });

  req.user = { id: payload.sub, email: payload.email, role: payload.role, name: payload.name };
  next();
}

/** Gestao de utilizadores e so pra ADMIN - atendente nao cria atendente. */
function requireAdmin(req, res, next) {
  if (req.user?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'acao restrita a administradores' });
  }
  next();
}

module.exports = { requireAuth, requireAdmin };
