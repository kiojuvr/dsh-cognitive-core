import { randomBytes } from 'node:crypto'

const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz'

/**
 * Sortable, collision-resistant id: `<prefix>_<time36><random>`.
 * The time prefix keeps insertion order readable without a separate index.
 */
export function newId(prefix: string, now: number = Date.now()): string {
  const time = now.toString(36).padStart(9, '0')
  const bytes = randomBytes(8)
  let random = ''
  for (const byte of bytes) random += ALPHABET[byte % 32]
  return `${prefix}_${time}${random}`
}
