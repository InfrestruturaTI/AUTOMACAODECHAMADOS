import { ChevronDown, Zap } from 'lucide-react';
import { cn } from '../../lib/cn';
import Menu, { MenuItem, MenuLabel } from '../../ui/Menu';

/**
 * As 6 acoes manuais num dropdown so. Antes elas ficavam soltas no header e
 * quebravam em duas linhas, empurrando o titulo - e nenhuma delas e de uso
 * constante (todas abrem um modal de confirmacao antes de disparar).
 *
 * `acoes` = { onMensagem, onAbrirPlantao, onEncerrarPlantao, onDespausas,
 *             onTablets, onFinalizar } e `carregando` = chave da que esta
 *             buscando dados.
 */
export default function ActionsMenu({ acoes, carregando }) {
  const grupos = [
    {
      titulo: 'Plantão',
      itens: [
        { chave: 'abrir', emoji: '🌅', label: 'Abrir plantão', descricao: 'Mensagem de bom dia nos grupos', onClick: acoes.onAbrirPlantao },
        { chave: 'encerrar', emoji: '🌙', label: 'Encerrar plantão', descricao: 'Fecha o dia e avisa a operação', onClick: acoes.onEncerrarPlantao },
      ],
    },
    {
      titulo: 'Rotinas',
      itens: [
        { chave: 'despausas', emoji: '📤', label: 'Validar despausas', descricao: 'Cobra confirmação dos materiais', onClick: acoes.onDespausas },
        { chave: 'tablets', emoji: '📱', label: 'Contagem de tablets', descricao: 'Lembrete e extração da contagem', onClick: acoes.onTablets },
        { chave: 'finalizar', emoji: '✅', label: 'Finalizar chamados', descricao: 'Encerra os chamados em aberto', onClick: acoes.onFinalizar },
      ],
    },
    {
      titulo: 'Avulso',
      itens: [
        { chave: 'mensagem', emoji: '💬', label: 'Enviar mensagem', descricao: 'Texto livre para grupos escolhidos', onClick: acoes.onMensagem },
      ],
    },
  ];

  return (
    <Menu
      trigger={({ aberto, alternar }) => (
        <button
          onClick={alternar}
          aria-expanded={aberto}
          className={cn(
            'inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-xs font-bold transition-all duration-200 active:scale-[.97]',
            'bg-gradient-to-br from-brand-500 to-violet-600 text-white shadow-glow hover:brightness-110'
          )}
        >
          <Zap size={14} />
          Ações
          <ChevronDown size={14} className={cn('transition-transform duration-200', aberto && 'rotate-180')} />
        </button>
      )}
    >
      {({ fechar }) => (
        <>
          {grupos.map((grupo) => (
            <div key={grupo.titulo}>
              <MenuLabel>{grupo.titulo}</MenuLabel>
              {grupo.itens.map((item) => (
                <MenuItem
                  key={item.chave}
                  emoji={item.emoji}
                  label={item.label}
                  descricao={item.descricao}
                  loading={carregando === item.chave}
                  onClick={() => {
                    fechar();
                    item.onClick();
                  }}
                />
              ))}
            </div>
          ))}
        </>
      )}
    </Menu>
  );
}
