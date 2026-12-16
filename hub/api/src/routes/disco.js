const express = require('express');
const discoAlertaService = require('../services/discoAlertaService');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

/** O que o vigia ve agora, sem mandar nada ao grupo. */
router.get('/', async (_req, res, next) => {
  try {
    res.json(await discoAlertaService.situacao());
  } catch (err) {
    next(err);
  }
});

/**
 * Força uma ronda agora. Respeita a janela de silêncio - não é um botão de
 * "mandar mensagem", é "verificar já em vez de esperar o intervalo".
 */
router.post('/verificar', async (_req, res, next) => {
  try {
    res.json({ resultado: await discoAlertaService.verificar({ forcar: true }) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
