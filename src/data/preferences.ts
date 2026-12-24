import type { Look, Preferences } from '../domain/ports.ts'
import { readValue, writeValue } from './db.ts'

const LOOK = 'preferences.look'

export const preferences: Preferences = {
  look: async () => (await readValue<Look>(LOOK)) ?? 'system',
  saveLook: (look) => writeValue(LOOK, look),
}
