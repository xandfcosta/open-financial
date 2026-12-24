import type { Transaction } from './projection.ts'

/** As mais novas até `today`. O banco já manda as próximas parcelas, com a data em que vão cair. */
export const latestTransactions = (transactions: Transaction[], { today, count }: { today: string; count: number }) =>
  transactions.filter(({ day }) => day <= today).slice(0, count)
