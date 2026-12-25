/** `connector` é o do Pluggy que tem o logo. Sem ele, a tela mostra as iniciais. */
export type Brand = { name: string; connector?: string }

/** Os bancos mais comuns, pelo código que o Banco Central dá a cada um. */
const BANKS: Record<string, Brand> = {
  '001': { name: 'Banco do Brasil', connector: '211' },
  '003': { name: 'Banco da Amazônia' },
  '004': { name: 'Banco do Nordeste' },
  '021': { name: 'Banestes', connector: '681' },
  '033': { name: 'Santander', connector: '208' },
  '041': { name: 'Banrisul' },
  '047': { name: 'Banese' },
  '070': { name: 'BRB' },
  '077': { name: 'Inter', connector: '215' },
  '085': { name: 'Ailos' },
  '102': { name: 'XP Investimentos', connector: '202' },
  '104': { name: 'Caixa', connector: '219' },
  '136': { name: 'Unicred', connector: '663' },
  '197': { name: 'Stone', connector: '243' },
  '208': { name: 'BTG Pactual', connector: '214' },
  '212': { name: 'Banco Original' },
  '218': { name: 'BS2', connector: '723' },
  '237': { name: 'Bradesco', connector: '203' },
  '260': { name: 'Nubank', connector: '212' },
  '290': { name: 'PagBank' },
  '318': { name: 'BMG' },
  '323': { name: 'Mercado Pago', connector: '206' },
  '336': { name: 'C6 Bank', connector: '226' },
  '341': { name: 'Itaú', connector: '201' },
  '348': { name: 'Banco XP', connector: '202' },
  '380': { name: 'PicPay', connector: '651' },
  '389': { name: 'Banco Mercantil' },
  '403': { name: 'Cora', connector: '250' },
  '422': { name: 'Safra', connector: '229' },
  '623': { name: 'Banco Pan' },
  '637': { name: 'Sofisa', connector: '714' },
  '655': { name: 'Banco BV', connector: '716' },
  '707': { name: 'Daycoval' },
  '748': { name: 'Sicredi', connector: '227' },
  '756': { name: 'Sicoob', connector: '228' },
}

/** O banco de um número como "260/0001/12345-6". Só as três partes juntas garantem que a primeira é o código. */
export function bankOf(transferNumber: string | null | undefined) {
  const code = transferNumber?.match(/^(\d{3})\/[^/]+\/[^/]+$/)?.[1]
  return code ? BANKS[code] : undefined
}
