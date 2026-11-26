import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
/**
 * One JSON document holding a workspace's state.
 *
 * The directory is the state: deleting `<projectRoot>/.dsh/<area>` resets the
 * document, which is the whole deletion story — there is no delete tool and no
 * soft-delete flag.
 *
 * Writes replace the document atomically (temp file + rename). Concurrent
 * writes from one process are serialized; separate processes are not
 * coordinated, so the last writer wins.
 *
 * A document that cannot be parsed or does not pass `validate` is *quarantined*
 * before the next write: it is renamed to `<file>.corrupt-<timestamp>` and the
 * write starts from an empty document. Reading such a file still yields the
 * empty document — a hand-edited or truncated file must not take the plugin
 * down — but the bytes are never thrown away, so the ledger stays recoverable.
 */
export class JsonStore {
    options;
    queue = Promise.resolve();
    constructor(options) {
        this.options = options;
    }
    get file() {
        return this.options.file;
    }
    async read() {
        return (await this.readDetailed()).doc;
    }
    /**
     * Run one read-modify-write against the document and persist the result.
     * The mutator receives the current document and returns the replacement plus
     * a result to hand back to the caller.
     */
    mutate(mutator) {
        const run = this.queue.then(async () => {
            const current = await this.readDetailed();
            // The document exists but is unusable. Move it aside first: writing over
            // it would erase a ledger that a human could still repair by hand.
            if (current.unreadable)
                await this.quarantine();
            const { doc, result } = await mutator(current.doc);
            await this.write(doc);
            return result;
        });
        this.queue = run.then(() => undefined, () => undefined);
        return run;
    }
    async readDetailed() {
        let raw;
        try {
            raw = await readFile(this.options.file, 'utf8');
        }
        catch (error) {
            if (error.code === 'ENOENT')
                return { doc: this.empty(), unreadable: false };
            throw error;
        }
        let parsed;
        try {
            parsed = JSON.parse(raw);
        }
        catch {
            return { doc: this.empty(), unreadable: true };
        }
        if (!isDocument(parsed))
            return { doc: this.empty(), unreadable: true };
        const candidate = parsed;
        const validate = this.options.validate;
        if (validate !== undefined && !validate(candidate))
            return { doc: this.empty(), unreadable: true };
        return { doc: candidate, unreadable: false };
    }
    /**
     * Move an unusable document out of the way. Failing to do so is fatal: the
     * alternative is a write that silently replaces it.
     */
    async quarantine() {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        // The suffix keeps two quarantines in the same millisecond from colliding,
        // which would silently overwrite the earlier recovery copy.
        const target = `${this.options.file}.corrupt-${stamp}-${randomUUID().slice(0, 8)}`;
        try {
            await rename(this.options.file, target);
        }
        catch (error) {
            const code = error.code;
            // Another process may have quarantined it first; that is the good case.
            if (code !== 'ENOENT') {
                throw new Error(`cannot read ${this.options.file} and cannot move it aside (${String(code)}); refusing to overwrite it`);
            }
        }
        this.options.onQuarantine?.(target);
        return { path: target };
    }
    empty() {
        return this.options.empty(this.options.workspace);
    }
    async write(doc) {
        await mkdir(path.dirname(this.options.file), { recursive: true });
        const tmp = `${this.options.file}.${randomUUID()}.tmp`;
        // Always stamp the current format version and the owning workspace:
        // reading an older or hand-edited document and writing it back repairs it
        // in place. Never let a missing `workspace` turn a real document into an
        // empty one that the next write then replaces.
        const stamped = {
            ...doc,
            schemaVersion: this.options.schemaVersion,
            workspace: this.options.workspace,
        };
        await writeFile(tmp, `${JSON.stringify(stamped, null, 2)}\n`, 'utf8');
        await rename(tmp, this.options.file);
    }
}
/**
 * The store only requires a JSON object; the document's own `validate` decides
 * whether the shape is usable. Requiring `workspace` here would discard a
 * hand-edited document that lost that field — and the next write would then
 * replace the real content with an empty ledger.
 */
function isDocument(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
