import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CardBill } from '../../domain/card-bills.ts'
import { limitBar, usedLimit } from './accounts.ts'
import { cardFace } from './card-face.ts'

test('o limite em uso só existe quando o banco informa os dois valores', () => {
  const account = {
    accountId: 'a',
    connectionId: 'i',
    institution: 'B',
    name: 'C',
    kind: 'credit',
    currency: 'BRL',
  } as const
  const used = (detail: object) => usedLimit({ ...account, detail: { day: '2026-12-24', ...detail } })
  assert.equal(usedLimit(account), undefined)
  assert.equal(used({ creditLimit: 5000 }), undefined)
  assert.equal(used({ creditLimit: 5000, availableLimit: 0 }), 5000)
  // Alguns bancos liberam mais do que o limite.
  assert.equal(used({ creditLimit: 5000, availableLimit: 6000 }), 0)
})

test('a barra divide o limite entre o usado e o disponível, sem passar das pontas', () => {
  const account = {
    accountId: 'a',
    connectionId: 'i',
    institution: 'B',
    name: 'C',
    kind: 'credit',
    currency: 'BRL',
  } as const
  const today = '2026-12-24'
  const open = (cents: number): CardBill => ({ month: '2027-01', status: 'open', cents, isFromBank: false })
  const widths = (creditLimit: number, availableLimit: number, bills: CardBill[] = []) =>
    [
      ...String(
        limitBar({ ...account, detail: { day: '2026-12-24', creditLimit, availableLimit } }, { bills, today }),
      ).matchAll(/ width="([\d.]+)" height="4"/g),
    ].map(([, width]) => Number(width))
  assert.deepEqual(widths(5000, 4000), [20, 79])
  assert.deepEqual(widths(5000, 5000), [0, 100])
  assert.deepEqual(widths(5000, 0), [100, 0])
  assert.deepEqual(widths(5000, -100), [100, 0])
  assert.deepEqual(widths(5000, 6000), [0, 100])
  assert.equal(limitBar(account, { bills: [], today }), undefined)
  // Com a fatura aberta, o usado se divide entre ela e as próximas.
  assert.deepEqual(widths(5000, 2500, [open(1000)]), [20, 29, 49])
  // A fatura pode passar do usado, se o banco ainda não atualizou o limite.
  assert.deepEqual(widths(5000, 4000, [open(1500)]), [20, 0, 79])
  assert.deepEqual(widths(0, 0), [])
})

test('o cartão tem a cor do banco e só o que foi informado', () => {
  const account = {
    accountId: 'a',
    connectionId: 'i',
    institution: 'B',
    name: 'Gold',
    kind: 'credit',
    currency: 'BRL',
    balance: { day: '2026-12-24', cents: -98040 },
  } as const
  const face = (detail?: object) => String(cardFace({ ...account, detail: detail && { day: '2026-12-24', ...detail } }))
  const plain = face()
  assert.match(plain, /data-bank="other"/)
  assert.match(plain, /980,40/)
  assert.doesNotMatch(plain, /Vence|final|−/)
  assert.match(face({ connector: '612' }), /data-bank="nubank"/)
  assert.match(face({ dueDay: '2027-01-05', lastDigits: '1234' }), /1234[\s\S]*Vence dia 5/)
})
