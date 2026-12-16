function onlyDigits(value) {
  return (value || '').replace(/\D/g, '');
}

/**
 * Verifica se algum dos alvos (numero de telefone e/ou LID do WAHA) foi
 * @mencionado na mensagem. O WhatsApp vem migrando contas para o formato LID
 * (identificador opaco, sem relacao numerica com o telefone), entao o mesmo
 * "alvo" pode aparecer tanto como telefone (@c.us) quanto como LID (@lid)
 * dependendo do contato/sessao - por isso aceitamos uma lista de alvos.
 *
 * Comparamos por igualdade exata (cobre LIDs) e, quando ambos os lados
 * parecem numero de telefone (>= 8 digitos), tambem pelos ultimos 8 digitos,
 * para tolerar variacoes de DDI e do "9" extra dos celulares brasileiros.
 */
function isTargetMentioned(mentionedIds, targets) {
  const targetDigitsList = (targets ?? []).map(onlyDigits).filter(Boolean);
  if (targetDigitsList.length === 0) return true; // gatilho desabilitado se nao ha alvo conhecido
  if (!Array.isArray(mentionedIds) || mentionedIds.length === 0) return false;

  return mentionedIds.some((id) => {
    const digits = onlyDigits(id);
    if (!digits) return false;

    return targetDigitsList.some(
      (target) => digits === target || (digits.length >= 8 && target.length >= 8 && digits.slice(-8) === target.slice(-8))
    );
  });
}

module.exports = { isTargetMentioned };
