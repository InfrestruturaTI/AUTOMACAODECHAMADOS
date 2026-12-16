const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const express = require('express');
const multer = require('multer');
const config = require('../config');
const mediaService = require('../services/mediaService');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

fs.mkdirSync(config.mediaDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.mediaDir),
  filename: (_req, file, cb) => {
    // Nome aleatorio: o nome original do ficheiro vem do cliente e nao serve
    // como caminho (".." e barras dariam escrita fora da pasta). O nome
    // bonito viaja a parte, no campo `filename` do envio.
    const ext = path.extname(file.originalname ?? '').slice(0, 10).replace(/[^.\w]/g, '');
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 32 * 1024 * 1024 }, // o WhatsApp recusa acima disso
});

/**
 * Recebe o anexo e devolve o caminho RELATIVO dele.
 *
 * Relativo, e nao absoluto, porque o mesmo valor tem dois destinos com
 * enderecos diferentes: o navegador (que o resolve contra a origem que
 * serviu a pagina) e o container do WAHA (que precisa de host.docker.internal).
 * Quem monta o absoluto pro WAHA e a rota de envio.
 */
/**
 * Baixa para ca a midia das mensagens que ainda apontam para fora.
 * Pode demorar - e por isso que nao corre sozinho a cada boot.
 */
router.post('/backfill', requireAuth, async (req, res, next) => {
  try {
    res.json(await mediaService.resgatarPendentes({ limite: Number(req.body?.limite) || 200 }));
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'nenhum ficheiro enviado' });

  res.status(201).json({
    path: `/media/${req.file.filename}`,
    mimetype: req.file.mimetype,
    filename: req.file.originalname,
    size: req.file.size,
  });
});

module.exports = router;
