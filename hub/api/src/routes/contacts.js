const express = require('express');
const contactService = require('../services/contactService');
const grupoService = require('../services/grupoService');
const avatarService = require('../services/avatarService');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

/**
 * Forca uma passagem das fotos de perfil agora. Normalmente nao e preciso -
 * elas enchem-se sozinhas em segundo plano - mas e util logo apos subir a
 * funcionalidade, quando ninguem tem foto ainda.
 */
router.post('/sync-avatars', async (_req, res, next) => {
  try {
    res.json({ resultado: await avatarService.sincronizar({ forcar: true }) });
  } catch (err) {
    next(err);
  }
});

/**
 * Forca a busca dos nomes de grupo agora, sem esperar a janela de 10 min.
 * Util logo apos ligar os grupos, quando chegam varios de uma vez.
 * Pode demorar: a listagem de conversas do WAHA e lenta.
 */
router.post('/sync-groups', async (_req, res, next) => {
  try {
    res.json({ resultado: await grupoService.sincronizarNomes({ forcar: true }) });
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const contacts = await contactService.listar({
      busca: String(req.query.q ?? ''),
      limite: Math.min(Number(req.query.limit) || 100, 500),
    });
    res.json({ contacts });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const contact = await contactService.buscarPorId(req.params.id);
    if (!contact) return res.status(404).json({ error: 'contacto nao encontrado' });
    res.json({ contact });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const { name, email, tags } = req.body ?? {};
    if (tags !== undefined && !Array.isArray(tags)) {
      return res.status(400).json({ error: 'tags precisa ser uma lista' });
    }
    const contact = await contactService.atualizar(req.params.id, { name, email, tags });
    if (!contact) return res.status(404).json({ error: 'contacto nao encontrado' });
    res.json({ contact });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
