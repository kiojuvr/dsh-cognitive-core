/**
 * Which directory a tool call or a prompt assembly is working in.
 *
 * `session.header.cwd` is the *original project* and never changes. The
 * effective directory does: `dsh-working-directory` commits it, and a subagent
 * started with a `cwd` begins elsewhere while keeping the parent's header.
 * Using the header alone makes a subagent working in another repository read and
 * write the parent's ledger (D46).
 *
 * The service is optional and Cordis-only, so this helper takes a lookup rather
 * than a Context: both plugins keep the same resolution without depending on
 * each other.
 */

/** The slice of an agent this helper needs. */
export interface SessionCarrier {
  readonly session?: { readonly header?: { readonly cwd?: string } }
}

/** The slice of `@deepseek-ai/dsh-working-directory` this helper uses. */
export interface WorkingDirectoryLike {
  get(session: unknown): string
}

/** Resolves the directory a tool call or a prompt assembly is working in. */
export type DirectoryResolver = (agent: SessionCarrier | undefined) => string | undefined

export function createDirectoryResolver(lookup: () => unknown): DirectoryResolver {
  return (agent) => {
    const session = agent?.session
    if (session === undefined) return undefined
    // Resolved per call: a plugin may be composed before the service exists.
    try {
      const candidate = lookup()
      if (candidate !== undefined && candidate !== null) {
        const service = candidate as WorkingDirectoryLike
        if (typeof service.get === 'function') {
          const directory = service.get(session)
          if (typeof directory === 'string' && directory !== '') return directory
        }
      }
    } catch {
      // A host that refuses the lookup, or a session the service does not own:
      // fall back to the header.
    }
    return session.header?.cwd
  }
}
