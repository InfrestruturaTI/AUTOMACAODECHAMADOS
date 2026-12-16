import {
  enviarBroadcast,
  enviarTeste,
  enviarMensagem,
  dispararPlantao,
  enviarPlantaoTeste,
  enviarLembreteTablets,
  enviarLembreteTeste,
  salvarLembreteTablets,
  extrairContagemTablets,
} from '../../api';
import BroadcastModal from '../BroadcastModal';
import FinalizarModal from '../FinalizarModal';
import MensagemModal from '../MensagemModal';
import PlantaoModal from '../PlantaoModal';
import TabletsModal from '../TabletsModal';

/**
 * Junta os 5 modais num componente so pra tirar ~50 linhas do Dashboard - a
 * ligacao de cada um com a sua funcao de envio mora aqui.
 */
export default function ModalsHost({ modais }) {
  const { finalizar, broadcast, mensagem, plantao, tablets } = modais;

  return (
    <>
      <FinalizarModal
        open={finalizar.aberto}
        onClose={finalizar.fechar}
        users={finalizar.users}
        abertos={finalizar.abertos}
        min={finalizar.limites.min}
        max={finalizar.limites.max}
        iniciais={finalizar.responsaveis}
        onConfirm={finalizar.confirmar}
      />

      <BroadcastModal
        open={broadcast.aberto}
        onClose={broadcast.fechar}
        dados={broadcast.dados}
        onEnviar={enviarBroadcast}
        onTeste={enviarTeste}
      />

      <MensagemModal
        open={mensagem.aberto}
        onClose={mensagem.fechar}
        dados={mensagem.dados}
        onEnviar={enviarMensagem}
        onTeste={enviarTeste}
      />

      <PlantaoModal
        open={plantao.tipo !== null}
        tipo={plantao.tipo}
        onClose={plantao.fechar}
        dados={plantao.dados}
        onDisparar={dispararPlantao}
        onTeste={enviarPlantaoTeste}
      />

      <TabletsModal
        open={tablets.aberto}
        onClose={tablets.fechar}
        dados={tablets.dados}
        onEnviar={enviarLembreteTablets}
        onTeste={enviarLembreteTeste}
        onSalvar={salvarLembreteTablets}
        onExtrair={extrairContagemTablets}
      />
    </>
  );
}
