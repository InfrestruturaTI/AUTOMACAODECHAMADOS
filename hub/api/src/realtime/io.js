const { Server } = require('socket.io');
const { verificar } = require('../auth/jwt');
const { origemPermitida } = require('../middleware/cors');

let io = null;

// Salas:
//   agents            -> todos os atendentes logados (eventos de caixa de entrada)
//   ticket:<id>       -> quem esta com aquela conversa aberta
const SALA_AGENTES = 'agents';

function init(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: origemPermitida, credentials: false },
    // A extensao pode ficar suspensa quando o Side Panel fecha; uma janela
    // curta de reconexao evita recriar a sessao a cada abrir/fechar.
    pingTimeout: 30000,
  });

  /**
   * Auth no handshake: o token vem em `auth.token` (Socket.io nao deixa mandar
   * header customizado no transporte websocket). Sem token valido a conexao
   * nem chega a ser aceite.
   */
  io.use((socket, next) => {
    const payload = verificar(socket.handshake.auth?.token);
    if (!payload) return next(new Error('nao autenticado'));

    socket.data.user = { id: payload.sub, name: payload.name, role: payload.role };
    next();
  });

  io.on('connection', (socket) => {
    socket.join(SALA_AGENTES);

    socket.on('ticket:join', (ticketId) => {
      if (typeof ticketId === 'string') socket.join(`ticket:${ticketId}`);
    });

    socket.on('ticket:leave', (ticketId) => {
      if (typeof ticketId === 'string') socket.leave(`ticket:${ticketId}`);
    });

    socket.on('disconnect', () => {
      // Nada a limpar: as salas saem junto com o socket.
    });
  });

  return io;
}

function emitirParaAgentes(evento, dados) {
  io?.to(SALA_AGENTES).emit(evento, dados);
}

function emitirParaTicket(ticketId, evento, dados) {
  io?.to(`ticket:${ticketId}`).emit(evento, dados);
}

module.exports = { init, emitirParaAgentes, emitirParaTicket };
