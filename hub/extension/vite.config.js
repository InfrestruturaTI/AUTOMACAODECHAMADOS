import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Carimbo do momento da build.
 *
 * Existe para responder a uma pergunta que custou tempo: "o painel que estou
 * a ver é o novo ou ficou o antigo em cache?". O Side Panel do Chrome nao
 * recarrega a pagina so por se recarregar a extensao, e sem este carimbo nao
 * ha como saber - a funcionalidade parece partida quando so esta velha.
 */
// Hora local, nao UTC: este valor existe para ser comparado com o relogio de
// quem esta a olhar para o painel.
const agora = new Date();
const CARIMBO = new Date(agora.getTime() - agora.getTimezoneOffset() * 60_000)
  .toISOString()
  .slice(0, 16)
  .replace('T', ' ');

export default defineConfig({
  plugins: [react()],
  define: { __BUILD__: JSON.stringify(CARIMBO) },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Sem hash no nome: o manifest.json aponta pros ficheiros por caminho
    // fixo, e um nome novo a cada build quebraria a referencia.
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name].js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name].[ext]',
      },
    },
  },
});
