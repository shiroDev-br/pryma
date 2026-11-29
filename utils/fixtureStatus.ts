/** Situação do jogo (código da API de futebol) em português. */
export function fixtureStatusLabel(short: string): string {
  switch (short) {
    case 'NS':
    case 'TBD':
      return 'Agendado';
    case '1H':
      return '1º Tempo';
    case 'HT':
      return 'Intervalo';
    case '2H':
      return '2º Tempo';
    case 'ET':
      return 'Prorrogação';
    case 'BT':
      return 'Intervalo Prorrog.';
    case 'P':
      return 'Pênaltis';
    case 'LIVE':
      return 'Ao Vivo';
    case 'FT':
      return 'Encerrado';
    case 'AET':
      return 'Encerrado (Prorr.)';
    case 'PEN':
      return 'Pênaltis';
    case 'PST':
      return 'Adiado';
    case 'CANC':
      return 'Cancelado';
    case 'ABD':
      return 'Abandonado';
    case 'AWD':
      return 'WO';
    case 'WO':
      return 'WO';
    default:
      return short;
  }
}
