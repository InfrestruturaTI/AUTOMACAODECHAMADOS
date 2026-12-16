import { useEffect, useRef, useState } from 'react';
import {
  X,
  Send,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  WifiOff,
  TabletSmartphone,
  RotateCcw,
  Save,
  ScanSearch,
  Copy,
  Check,
  Users,
  CalendarRange,
  Download,
  BellOff,
} from 'lucide-react';
import SeletorGrupos from './SeletorGrupos';
import { getPeriodo, iniciarPeriodo, cancelarPeriodo, baixarPlanilhaPeriodo } from '../api';

// O tempo e medido: a varredura le ~70 grupos e o custo cresce com o tamanho da
// janela. Fica escrito porque esperar 4 minutos sem aviso parece travamento.
// O tempo e medido: a varredura le ~60 grupos e o custo cresce com a janela.
// Fica escrito porque esperar 2 minutos sem aviso parece travamento. Nao existe
// opcao maior que 3 dias porque a partir dai os grupos de suporte estouram o
// timeout - e meia contagem e pior que contagem nenhuma.
const JANELAS = [
  { dias: 1, label: 'Hoje', estimativa: 'uns 30 segundos' },
  { dias: 2, label: '2 dias', estimativa: 'cerca de 1 minuto' },
  { dias: 3, label: '3 dias', estimativa: 'cerca de 2 minutos' },
];

/**
 * Modal da contagem de tablets.
 *
 * Duas metades do mesmo ciclo: a aba "Lembrete" pede a contagem nos grupos (com
 * o texto editavel antes de sair), a aba "Contagem" le de volta o que as lojas
 * responderam. A edicao vem antes do envio de proposito - o lembrete muda com o
 * turno e com quem esta de plantao, e mensagem em grupo nao tem desfazer.
 */
export default function TabletsModal({ open, onClose, dados, onEnviar, onTeste, onSalvar, onExtrair }) {
  const [aba, setAba] = useState('lembrete');
  const [lembrete, setLembrete] = useState('');
  const [destinos, setDestinos] = useState([]);
  const [numeroTeste, setNumeroTeste] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [testando, setTestando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const [testeOk, setTesteOk] = useState(null);
  const [erro, setErro] = useState(null);
  const [resultadoEnvio, setResultadoEnvio] = useState(null);
  const [contagem, setContagem] = useState(null);
  const [extraindo, setExtraindo] = useState(false);
  const [dias, setDias] = useState(1);

  const dadosRef = useRef(dados);
  dadosRef.current = dados;

  useEffect(() => {
    if (!open) return;
    setAba('lembrete');
    setLembrete(dadosRef.current?.lembrete ?? '');
    setDestinos((dadosRef.current?.grupos ?? []).map((g) => g.id));
    setNumeroTeste(dadosRef.current?.numeroTeste ?? '');
    setContagem(dadosRef.current?.ultimaContagem ?? null);
    setErro(null);
    setTesteOk(null);
    setSalvo(false);
    setResultadoEnvio(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && !extraindo && !enviando && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose, extraindo, enviando]);

  if (!open) return null;

  const grupos = dados?.grupos ?? [];
  const whatsappOk = dados?.whatsappOk !== false;
  const podeEnviar = lembrete.trim().length > 0 && destinos.length > 0 && whatsappOk;

  async function acao(setLoading, fn) {
    setLoading(true);
    setErro(null);
    try {
      await fn();
    } catch (e) {
      setErro(e.message);
    } finally {
      setLoading(false);
    }
  }

  const enviar = () => acao(setEnviando, async () => setResultadoEnvio(await onEnviar(lembrete.trim(), destinos)));

  const testar = () =>
    acao(setTestando, async () => {
      setTesteOk(null);
      await onTeste(numeroTeste, lembrete.trim());
      setTesteOk(numeroTeste);
    });

  const salvar = () =>
    acao(setSalvando, async () => {
      await onSalvar(lembrete.trim());
      setSalvo(true);
      setTimeout(() => setSalvo(false), 2500);
    });

  const extrair = () =>
    acao(setExtraindo, async () => {
      setAba('contagem');
      setContagem(await onExtrair(dias));
    });

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4">
      <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-md" onClick={onClose} />

      <div className="relative my-auto w-full max-w-2xl rounded-2xl border border-white/40 bg-white/70 shadow-2xl shadow-slate-900/20 backdrop-blur-2xl dark:border-white/10 dark:bg-slate-900/70">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/60 to-transparent dark:via-white/20" />

        <div className="flex items-start justify-between gap-4 border-b border-slate-200/60 px-6 py-4 dark:border-slate-700/50">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-cyan-600 text-white shadow-lg shadow-sky-500/25">
              <TabletSmartphone size={17} />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight">Contagem de tablets</h2>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                <Users size={12} />
                {grupos.length} grupo{grupos.length === 1 ? '' : 's'} de loja
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-200/60 dark:hover:bg-slate-700/60"
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex gap-1 border-b border-slate-200/60 px-6 dark:border-slate-700/50">
          {[
            { key: 'lembrete', label: 'Pedir a contagem' },
            { key: 'contagem', label: 'Extrair a contagem' },
            { key: 'periodo', label: 'Período e planilha' },
          ].map((t) => (
            <button
              key={t.key}
              onClick={() => setAba(t.key)}
              className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-semibold transition ${
                aba === t.key
                  ? 'border-sky-500 text-sky-600 dark:text-sky-400'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="px-6 py-5">
          {!whatsappOk && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50/70 px-3 py-2.5 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              <WifiOff size={15} className="mt-0.5 shrink-0" />
              WhatsApp desconectado. Sem sessao nao da pra pedir nem pra ler a contagem.
            </div>
          )}

          {aba === 'lembrete' ? (
            resultadoEnvio ? (
              <ResultadoEnvio resultado={resultadoEnvio} />
            ) : (
              <>
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                    Lembrete
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setLembrete(dados?.lembretePadrao ?? '')}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 transition hover:bg-slate-200/60 dark:hover:bg-slate-700/60"
                    >
                      <RotateCcw size={11} />
                      Restaurar padrao
                    </button>
                    <button
                      onClick={salvar}
                      disabled={salvando || !lembrete.trim()}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 transition hover:bg-slate-200/60 disabled:opacity-40 dark:hover:bg-slate-700/60"
                    >
                      {salvando ? <Loader2 size={11} className="animate-spin" /> : salvo ? <Check size={11} /> : <Save size={11} />}
                      {salvo ? 'Salvo' : 'Salvar'}
                    </button>
                  </div>
                </div>

                <textarea
                  value={lembrete}
                  onChange={(e) => setLembrete(e.target.value)}
                  rows={10}
                  className="w-full resize-y rounded-xl border border-slate-300/70 bg-white/70 px-3.5 py-2.5 font-mono text-[13px] leading-relaxed shadow-sm outline-none transition focus:border-sky-400 dark:border-slate-600/70 dark:bg-slate-800/60"
                />
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Vai exatamente assim, uma mensagem por grupo, com pausa entre os envios. O texto fica salvo pro
                  proximo disparo.
                </p>

                <div className="mt-3 rounded-xl border border-amber-200/70 bg-amber-50/60 px-3 py-2 text-[11px] leading-relaxed text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
                  Mantenha o formato <strong>Nome da Loja: Quantidade</strong> no texto. A extracao entende varias
                  grafias, mas e esse formato que acerta 100%.
                </div>

                <div className="mt-4 rounded-xl border border-slate-200/70 bg-white/50 p-3 dark:border-slate-700/50 dark:bg-slate-800/40">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                    Testar antes
                  </p>
                  <div className="flex gap-2">
                    <input
                      value={numeroTeste}
                      onChange={(e) => setNumeroTeste(e.target.value)}
                      placeholder="61992127911"
                      className="min-w-0 flex-1 rounded-lg border border-slate-300/70 bg-white/70 px-3 py-1.5 text-sm outline-none transition focus:border-sky-400 dark:border-slate-600/70 dark:bg-slate-800/60"
                    />
                    <button
                      onClick={testar}
                      disabled={testando || !numeroTeste.trim() || !lembrete.trim() || !whatsappOk}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300/70 px-3 py-1.5 text-xs font-semibold transition hover:bg-slate-200/60 disabled:opacity-40 dark:border-slate-600/70 dark:hover:bg-slate-700/60"
                    >
                      {testando ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                      Enviar teste
                    </button>
                  </div>
                  {testeOk && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 size={13} />
                      Teste enviado para {testeOk}. Confere no WhatsApp antes de disparar.
                    </p>
                  )}
                </div>

                <p className="mt-4 mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  Destinos
                </p>
                <SeletorGrupos grupos={grupos} selecionados={destinos} onChange={setDestinos} cor="sky" />
              </>
            )
          ) : aba === 'contagem' ? (
            <Contagem
              contagem={contagem}
              extraindo={extraindo}
              dias={dias}
              setDias={setDias}
              onExtrair={extrair}
            />
          ) : (
            <Periodo />
          )}

          {erro && (
            <p className="mt-3 flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              {erro}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200/60 px-6 py-4 dark:border-slate-700/50">
          <button
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-700/60"
          >
            Fechar
          </button>
          {aba === 'lembrete' && !resultadoEnvio && (
            <button
              onClick={enviar}
              disabled={!podeEnviar || enviando}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-sky-500/25 transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
            >
              {enviando ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              {enviando ? 'Enviando...' : `Pedir para ${destinos.length} grupos`}
            </button>
          )}
          {aba === 'periodo' && <span />}
          {aba === 'contagem' && (
            <button
              onClick={extrair}
              disabled={extraindo || !whatsappOk}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-sky-500/25 transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
            >
              {extraindo ? <Loader2 size={15} className="animate-spin" /> : <ScanSearch size={15} />}
              {extraindo ? 'Lendo os grupos...' : 'Extrair agora'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ResultadoEnvio({ resultado }) {
  return (
    <div>
      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 size={16} />
        Lembrete enviado para {resultado.enviados.length} de {resultado.total} grupos
      </p>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        Depois que as lojas responderem, volte na aba <strong>Extrair a contagem</strong>.
      </p>

      {resultado.falhas.length > 0 && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50/70 p-3 dark:border-red-500/20 dark:bg-red-500/10">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
            <AlertTriangle size={13} />
            {resultado.falhas.length} falharam
          </p>
          {resultado.falhas.map((f) => (
            <p key={f.label} className="mt-1 text-xs text-red-600 dark:text-red-400">
              {f.label}: {String(f.erro).slice(0, 80)}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

function horario(iso) {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function Contagem({ contagem, extraindo, dias, setDias, onExtrair }) {
  const [copiado, setCopiado] = useState(false);

  if (extraindo) {
    const estimativa = JANELAS.find((j) => j.dias === dias)?.estimativa ?? 'um pouco';
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-14 text-slate-500">
        <Loader2 size={26} className="animate-spin" />
        <p className="text-sm font-medium">Lendo as mensagens dos grupos...</p>
        <p className="text-xs text-slate-400">Sao cerca de 70 grupos, leva {estimativa}.</p>
      </div>
    );
  }

  if (!contagem) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12 text-center text-slate-500">
        <ScanSearch size={28} className="text-slate-400" />
        <p className="text-sm font-medium">Nenhuma contagem extraida ainda</p>
        <p className="max-w-sm text-xs text-slate-400">
          A extracao le as respostas das lojas nos grupos de caixa, operacional e suporte, e monta a contagem por
          loja.
        </p>
        <JanelaSeletor dias={dias} setDias={setDias} />
        <button
          onClick={onExtrair}
          className="mt-1 inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-sky-500/25 transition hover:bg-sky-500"
        >
          <ScanSearch size={15} />
          Extrair agora
        </button>
      </div>
    );
  }

  const texto = [
    `Contagem de tablets - ${horario(contagem.geradoEm)}`,
    '',
    ...contagem.lojas.map((l) => `${l.sigla}: ${l.quantidade}`),
    '',
    `Total: ${contagem.total} em ${contagem.lojas.length} lojas`,
    contagem.semContagem.length > 0 ? `Sem contagem: ${contagem.semContagem.map((s) => s.sigla).join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  /**
   * O painel e servido em HTTP puro na rede da loja, e fora de contexto seguro
   * o navegador simplesmente nao expoe `navigator.clipboard` - o botao morreria
   * com "cannot read properties of undefined". Dai o plano B com textarea.
   */
  async function copiar() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(texto);
      } else {
        const area = document.createElement('textarea');
        area.value = texto;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      // Copiar falhou (navegador antigo, permissao negada): o resumo continua
      // na tela pra selecionar na mao, entao nao vale quebrar o modal por isso.
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <JanelaSeletor dias={dias} setDias={setDias} />
        <button
          onClick={copiar}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300/70 px-2.5 py-1.5 text-[11px] font-semibold transition hover:bg-slate-200/60 dark:border-slate-600/70 dark:hover:bg-slate-700/60"
        >
          {copiado ? <Check size={12} /> : <Copy size={12} />}
          {copiado ? 'Copiado' : 'Copiar resumo'}
        </button>
      </div>

      <div className="mb-3 grid grid-cols-3 gap-2">
        <Placar label="Tablets" valor={contagem.total} destaque />
        <Placar label="Lojas que responderam" valor={contagem.lojas.length} />
        <Placar label="Sem contagem" valor={contagem.semContagem.length} alerta={contagem.semContagem.length > 0} />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200/70 dark:border-slate-700/50">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/80 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2">Loja</th>
              <th className="px-3 py-2 text-right">Tablets</th>
              <th className="px-3 py-2">Quando</th>
              <th className="px-3 py-2">Origem</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {contagem.lojas.map((l) => (
              <tr key={l.loja} className="align-top">
                <td className="px-3 py-2">
                  <p className="font-medium text-slate-800 dark:text-slate-100">{l.loja}</p>
                  <p className="font-mono text-[10px] text-slate-400">{l.sigla}</p>
                  {l.observacao && <p className="mt-0.5 text-[10px] text-amber-600 dark:text-amber-400">+ {l.observacao}</p>}
                </td>
                <td className="px-3 py-2 text-right text-sm font-bold tabular-nums text-slate-800 dark:text-slate-100">
                  {l.quantidade}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-slate-500">
                  {horario(l.quando)}
                  <span className="ml-1 text-[10px] text-slate-400">({l.turno})</span>
                </td>
                <td className="px-3 py-2 text-slate-500">
                  <p className="truncate text-[11px]">{l.grupo}</p>
                  <p className="truncate font-mono text-[10px] text-slate-400">&ldquo;{l.trecho}&rdquo;</p>
                </td>
              </tr>
            ))}
            {contagem.lojas.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-8 text-center text-slate-400">
                  Nenhuma loja respondeu a contagem nesta janela.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {contagem.semContagem.length > 0 && (
        <div className="mt-3 rounded-xl border border-amber-200/70 bg-amber-50/60 p-3 dark:border-amber-500/20 dark:bg-amber-500/10">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
            Sem contagem nesta janela
          </p>
          <p className="mt-1 text-xs text-amber-800/90 dark:text-amber-300/90">
            {contagem.semContagem.map((s) => s.loja).join(', ')}
          </p>
        </div>
      )}

      {contagem.falhas?.length > 0 && (
        <p className="mt-3 flex items-start gap-1.5 text-[11px] text-red-600 dark:text-red-400">
          <AlertTriangle size={12} className="mt-0.5 shrink-0" />
          {contagem.falhas.length} grupo(s) nao puderam ser lidos: {contagem.falhas.map((f) => f.grupo).join(', ')}
        </p>
      )}

      {/* Grupo que bateu o teto de leitura pode ter contagem mais antiga que
          ficou de fora. Aparece porque "sem contagem" por truncamento e "sem
          contagem" porque a loja nao respondeu exigem acoes diferentes. */}
      {contagem.truncados?.length > 0 && (
        <p className="mt-2 flex items-start gap-1.5 text-[11px] text-amber-600 dark:text-amber-400">
          <AlertTriangle size={12} className="mt-0.5 shrink-0" />
          {contagem.truncados.length} grupo(s) tiveram mais mensagens do que o lido na janela ({contagem.truncados.join(', ')}).
          Se alguma loja deles estiver como &ldquo;sem contagem&rdquo;, confira no grupo.
        </p>
      )}

      <p className="mt-3 text-[11px] text-slate-400">
        Extraido em {horario(contagem.geradoEm)} · {contagem.gruposVarridos} grupos · janela de{' '}
        {contagem.janela.dias} dia{contagem.janela.dias > 1 ? 's' : ''} · vale a ultima contagem de cada loja
      </p>
    </div>
  );
}

function minutosDesde(iso) {
  const seg = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seg < 90) return `${seg}s`;
  const min = Math.round(seg / 60);
  return min < 90 ? `${min} min` : `${(min / 60).toFixed(1)}h`;
}

const hoje = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
const diasAtras = (n) => new Date(Date.now() - 3 * 3600 * 1000 - n * 86400000).toISOString().slice(0, 10);

/**
 * Extracao de um periodo longo (ate 2 meses).
 *
 * Roda como tarefa de fundo no servidor e esta aba so pergunta como vai, de 5
 * em 5 segundos: um mes leva dezenas de minutos, entao nao da pra prender a
 * tela esperando. Da pra fechar o modal e voltar depois - o progresso continua.
 */
function Periodo() {
  const [tarefa, setTarefa] = useState(null);
  const [de, setDe] = useState(diasAtras(30));
  const [ate, setAte] = useState(hoje());
  const [erro, setErro] = useState(null);
  const [iniciando, setIniciando] = useState(false);

  useEffect(() => {
    let vivo = true;
    const consultar = async () => {
      try {
        const estado = await getPeriodo();
        if (!vivo) return;
        setTarefa(estado);
        if (estado.de) setDe(estado.de);
        if (estado.ate) setAte(estado.ate);
      } catch {
        // Falha de rede aqui nao e critica: a proxima consulta tenta de novo.
      }
    };
    consultar();
    const timer = setInterval(consultar, 5000);
    return () => {
      vivo = false;
      clearInterval(timer);
    };
  }, []);

  async function comecar() {
    setIniciando(true);
    setErro(null);
    try {
      setTarefa(await iniciarPeriodo(de, ate));
    } catch (e) {
      setErro(e.message);
    } finally {
      setIniciando(false);
    }
  }

  const rodando = tarefa?.estado === 'rodando';
  const pronto = tarefa?.estado === 'pronto';
  const p = tarefa?.progresso;
  // A barra anda por LEITURA (grupo x fatia). Por fatia ela ficava parada mais
  // de meia hora e parecia travada.
  const pct = p?.totalLeituras ? Math.round((p.leituras / p.totalLeituras) * 100) : 0;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
          De
          <input
            type="date"
            value={de}
            onChange={(e) => setDe(e.target.value)}
            disabled={rodando}
            className="mt-0.5 block rounded-lg border border-slate-300/70 bg-white/70 px-2 py-1 text-sm font-normal outline-none focus:border-sky-400 disabled:opacity-50 dark:border-slate-600/70 dark:bg-slate-800/60"
          />
        </label>
        <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
          Até
          <input
            type="date"
            value={ate}
            onChange={(e) => setAte(e.target.value)}
            disabled={rodando}
            className="mt-0.5 block rounded-lg border border-slate-300/70 bg-white/70 px-2 py-1 text-sm font-normal outline-none focus:border-sky-400 disabled:opacity-50 dark:border-slate-600/70 dark:bg-slate-800/60"
          />
        </label>
        <button
          onClick={comecar}
          disabled={rodando || iniciando}
          className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white shadow-lg shadow-sky-500/25 transition hover:bg-sky-500 disabled:opacity-40 disabled:shadow-none"
        >
          {rodando || iniciando ? <Loader2 size={14} className="animate-spin" /> : <CalendarRange size={14} />}
          {rodando ? 'Extraindo...' : 'Extrair período'}
        </button>
        {rodando && (
          <button
            onClick={() => cancelarPeriodo().catch((e) => setErro(e.message))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300/70 px-3 py-1.5 text-sm font-semibold transition hover:bg-slate-200/60 dark:border-slate-600/70 dark:hover:bg-slate-700/60"
          >
            <X size={14} />
            Parar
          </button>
        )}
        {pronto && (
          <button
            onClick={baixarPlanilhaPeriodo}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-500"
          >
            <Download size={14} />
            Baixar planilha
          </button>
        )}
      </div>

      <p className="mb-3 text-[11px] text-slate-500 dark:text-slate-400">
        Até {tarefa?.maxDias ?? 62} dias. Roda no servidor — dá pra fechar o painel e voltar depois. Anda devagar de
        propósito, um grupo por vez: em ritmo mais rápido o WhatsApp satura e o bot passa a ignorar os pedidos das
        lojas. Um mês leva algumas horas — o ideal é disparar fora do horário de pico.
      </p>

      {erro && (
        <p className="mb-3 flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          {erro}
        </p>
      )}

      {rodando && (
        <div className="mb-3 rounded-xl border border-sky-200/70 bg-sky-50/60 p-3 dark:border-sky-500/20 dark:bg-sky-500/10">
          <p className="flex items-center gap-2 text-xs font-semibold text-sky-800 dark:text-sky-300">
            <Loader2 size={13} className="animate-spin" />
            {pct}% · leitura {p.leituras ?? 0} de {p.totalLeituras ?? '—'} · {p.contagens} contagens
          </p>
          {/* "Lento" e "travado" sao parecidos na tela. O tempo desde a ultima
              leitura concluida e o que separa os dois. */}
          <p className="mt-1 text-[11px] text-sky-700/80 dark:text-sky-300/70">
            rodando há {minutosDesde(tarefa.iniciadoEm)} · última leitura concluída há{' '}
            {p.ultimaLeituraEm ? minutosDesde(p.ultimaLeituraEm) : 'nenhuma ainda'}
            {' · '}cada leitura no WhatsApp leva de 30s a 2min
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-sky-200/60 dark:bg-sky-500/20">
            <div className="h-full rounded-full bg-sky-500 transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      {tarefa?.estado === 'erro' && (
        <p className="mb-3 flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          A extração falhou: {tarefa.erro}
        </p>
      )}

      {tarefa?.resumo && <ResumoPeriodo resumo={tarefa.resumo} />}

      {!tarefa?.resumo && !rodando && (
        <div className="flex flex-col items-center gap-2 py-8 text-center text-slate-400">
          <CalendarRange size={26} />
          <p className="text-sm font-medium">Nenhum período extraído ainda</p>
          <p className="max-w-sm text-xs">
            Escolha as datas e aperte extrair. A planilha sai com cinco abas, incluindo as cobranças que as lojas
            ignoraram.
          </p>
        </div>
      )}
    </div>
  );
}

function ResumoPeriodo({ resumo }) {
  return (
    <div>
      <div className="mb-3 grid grid-cols-4 gap-2">
        <Placar label="Tablets" valor={resumo.total} destaque />
        <Placar label="Contagens" valor={resumo.totalContagens} />
        <Placar label="Cobranças" valor={resumo.totalCobrancas} />
        <Placar label="Ignoradas" valor={resumo.totalIgnoradas} alerta={resumo.totalIgnoradas > 0} />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200/70 dark:border-slate-700/50">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/80 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2">Loja</th>
              <th className="px-3 py-2 text-right">Tablets</th>
              <th className="px-3 py-2 text-right">Dias</th>
              <th className="px-3 py-2 text-right">Cobranças</th>
              <th className="px-3 py-2">Ignoradas</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {resumo.lojas.map((l) => (
              <tr key={l.sigla} className="align-top">
                <td className="px-3 py-2">
                  <p className="font-medium text-slate-800 dark:text-slate-100">{l.loja}</p>
                  <p className="font-mono text-[10px] text-slate-400">{l.sigla}</p>
                </td>
                <td className="px-3 py-2 text-right text-sm font-bold tabular-nums">{l.quantidade ?? '—'}</td>
                <td className="px-3 py-2 text-right tabular-nums text-slate-500">{l.diasComContagem}</td>
                <td className="px-3 py-2 text-right tabular-nums text-slate-500">{l.cobrancas}</td>
                <td className="px-3 py-2">
                  {l.ignoradas === 0 ? (
                    <span className="text-emerald-600 dark:text-emerald-400">nenhuma</span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                        <BellOff size={11} />
                        {l.ignoradas}
                      </span>
                      <p className="mt-0.5 text-[10px] leading-snug text-slate-500">
                        {l.datasIgnoradas.slice(0, 6).join(' · ')}
                        {l.datasIgnoradas.length > 6 && ` · +${l.datasIgnoradas.length - 6}`}
                      </p>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-2 text-[11px] text-slate-400">
        {resumo.dias} dias com registro · a planilha traz a lista completa de datas ignoradas
        {resumo.falhas > 0 && ` · ${resumo.falhas} leituras falharam`}
      </p>
    </div>
  );
}

function JanelaSeletor({ dias, setDias }) {
  return (
    <div className="inline-flex gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800/60">
      {JANELAS.map((j) => (
        <button
          key={j.dias}
          onClick={() => setDias(j.dias)}
          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
            dias === j.dias
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
              : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
          }`}
        >
          {j.label}
        </button>
      ))}
    </div>
  );
}

function Placar({ label, valor, destaque, alerta }) {
  return (
    <div
      className={`rounded-xl border p-3 ${
        alerta
          ? 'border-amber-200/70 bg-amber-50/60 dark:border-amber-500/20 dark:bg-amber-500/10'
          : 'border-slate-200/70 bg-white/60 dark:border-slate-700/50 dark:bg-slate-800/40'
      }`}
    >
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</p>
      <p
        className={`mt-0.5 font-bold tabular-nums ${destaque ? 'text-2xl text-sky-600 dark:text-sky-400' : 'text-xl text-slate-800 dark:text-slate-100'}`}
      >
        {valor}
      </p>
    </div>
  );
}
