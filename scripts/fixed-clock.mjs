// Os testes vivem sempre no mesmo dia e começam na mesma hora: nenhum pode depender de quando roda. Basta importar.

/** Quarta-feira, ao meio-dia em Brasília, longe da virada do dia, do mês e do ano. */
const START = '2026-12-16T12:00:00-03:00'

/** Adianta ou atrasa o relógio, que continua andando. Roda também no navegador: só pode usar o que recebe. */
function shiftClock(shift) {
  // Cada arquivo do app traz este trecho, e uma página carrega mais de um.
  if (globalThis.isClockShifted) return
  globalThis.isClockShifted = true
  const RealDate = Date
  function ShiftedDate(...parts) {
    if (!new.target) return new ShiftedDate().toString()
    return Reflect.construct(RealDate, parts.length ? parts : [ShiftedDate.now()], new.target)
  }
  Object.setPrototypeOf(ShiftedDate, RealDate)
  // O mesmo protótipo: uma data criada antes continua sendo `instanceof Date`.
  ShiftedDate.prototype = RealDate.prototype
  ShiftedDate.now = () => RealDate.now() + shift
  globalThis.Date = ShiftedDate
}

const shift = Date.parse(START) - Date.now()
shiftClock(shift)

/** Põe o mesmo relógio no app gerado para o teste: na página e no service worker. */
export const fixedClock = {
  name: 'fixed-clock',
  renderChunk: (code) => `(${shiftClock})(${shift});\n${code}`,
}
