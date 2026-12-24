/** Os bancos mais comuns, pelo código que o Banco Central dá a cada um. */
const NAMES: Record<string, string> = {
  '001': 'Banco do Brasil',
  '003': 'Banco da Amazônia',
  '004': 'Banco do Nordeste',
  '021': 'Banestes',
  '033': 'Santander',
  '041': 'Banrisul',
  '047': 'Banese',
  '070': 'BRB',
  '077': 'Inter',
  '085': 'Ailos',
  '102': 'XP Investimentos',
  '104': 'Caixa',
  '136': 'Unicred',
  '197': 'Stone',
  '208': 'BTG Pactual',
  '212': 'Banco Original',
  '218': 'BS2',
  '237': 'Bradesco',
  '260': 'Nubank',
  '290': 'PagBank',
  '318': 'BMG',
  '323': 'Mercado Pago',
  '336': 'C6 Bank',
  '341': 'Itaú',
  '348': 'Banco XP',
  '380': 'PicPay',
  '389': 'Banco Mercantil',
  '403': 'Cora',
  '422': 'Safra',
  '623': 'Banco Pan',
  '637': 'Sofisa',
  '655': 'Banco BV',
  '707': 'Daycoval',
  '748': 'Sicredi',
  '756': 'Sicoob',
}

/** O banco de um número como "260/0001/12345-6". Só as três partes juntas garantem que a primeira é o código. */
export function bankOf(transferNumber: string | null | undefined) {
  const code = transferNumber?.match(/^(\d{3})\/[^/]+\/[^/]+$/)?.[1]
  return code && NAMES[code]
}
