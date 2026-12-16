import { io } from 'socket.io-client';
let socket = null;

/**
 * Liga ao Socket.io com o JWT no handshake (`auth.token`) - o transporte
 * websocket nao aceita header customizado, por isso o token vai por ali.
 */
export function ligar(baseUrl, token) {
  desligar();
  socket = io(baseUrl, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnectionDelay: 1000,
    reconnectionDelayMax: 8000,
  });
  return socket;
}

export function desligar() {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
}

export function obter() {
  return socket;
}
