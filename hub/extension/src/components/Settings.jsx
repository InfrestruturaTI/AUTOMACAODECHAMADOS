import { useState } from 'react';
import { ArrowLeft, Bell, Save, Server } from 'lucide-react';
export default function Settings({ config, onSalvarUrl, onAlternarNotificacoes, onVoltar }) {
  const [url, setUrl] = useState(config.apiBaseUrl);
  const [guardando, setGuardando] = useState(false);

  async function salvar() {
    setGuardando(true);
    try {
      await onSalvarUrl(url.trim().replace(/\/$/, ''));
      onVoltar();
    } finally {
      setGuardando(false);
    }
  }

  const mudou = url.trim().replace(/\/$/, '') !== config.apiBaseUrl;

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-2 border-b border-border px-2 py-2">
        <button
          onClick={onVoltar}
          aria-label="Voltar"
          className="toque rounded-lg p-1.5 text-muted transition hover:bg-surface-2"
        >
          <ArrowLeft size={17} />
        </button>
        <h2 className="text-sm font-bold">Configurações</h2>
      </header>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
            <Server size={11} />
            Endereço da API
          </label>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="http://localhost:4000"
            className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm outline-none transition focus:border-accent"
          />
          <p className="mt-1.5 text-[10px] leading-relaxed text-muted">
            Mudar o endereço termina a sessão atual — o token pertence à instalação anterior. Para
            acesso fora de casa, use aqui a URL do túnel Cloudflare.
          </p>
          <button
            onClick={salvar}
            disabled={!mudou || guardando}
            className="mt-2.5 inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-40"
          >
            <Save size={13} />
            Salvar
          </button>
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border p-3 transition hover:bg-surface-2">
          <input
            type="checkbox"
            checked={config.notificacoes}
            onChange={(e) => onAlternarNotificacoes(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[color:var(--accent)]"
          />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs font-bold">
              <Bell size={12} />
              Notificações do sistema
            </span>
            <span className="mt-0.5 block text-[10px] leading-relaxed text-muted">
              Avisa quando chega mensagem de uma conversa que não está aberta. Só funciona com o
              painel lateral aberto — ver as limitações no README.
            </span>
          </span>
        </label>

        {/* Quando algo "não funciona", esta linha é a primeira coisa a olhar:
            o Side Panel do Chrome não recarrega a página só por se recarregar
            a extensão, e painel velho parece funcionalidade partida. */}
        <p className="pt-1 text-[10px] text-muted">
          Versão do painel: <span className="font-mono">{__BUILD__}</span>
        </p>
      </div>
    </div>
  );
}
