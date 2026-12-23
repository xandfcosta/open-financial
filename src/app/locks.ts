/** Espera a vez e roda sem ninguém junto, nem de outra aba. */
export const whenFree = async <T>(name: string, work: () => Promise<T>): Promise<T> =>
  await navigator.locks.request(name, () => work())

/** Roda só se ninguém estiver com a trava. Diz se rodou. */
export const unlessBusy = async (name: string, work: () => Promise<void>): Promise<boolean> =>
  await navigator.locks.request(name, { ifAvailable: true }, async (lock) => {
    if (lock) await work()
    return Boolean(lock)
  })
