/** Every workspace document carries the format version and the workspace it belongs to. */
export interface StoreDocument {
    schemaVersion: number;
    workspace: string;
}
export interface JsonStoreOptions<TDoc extends StoreDocument> {
    /** Absolute path of the JSON document. */
    file: string;
    /** Format version written on every save; reading an older document upgrades it. */
    schemaVersion: number;
    /** The workspace this document belongs to, recorded on creation. */
    workspace: string;
    /** Build the empty document. Called for a missing, unreadable, or foreign file. */
    empty(workspace: string): TDoc;
    /** Reject a parsed document that is not this shape. */
    validate?(value: unknown): value is TDoc;
    /** Called after an unreadable document has been moved aside, before the write. */
    onQuarantine?(quarantinePath: string): void;
}
/** Where an unreadable document was moved before it was replaced. */
export interface QuarantineResult {
    path: string;
}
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
export declare class JsonStore<TDoc extends StoreDocument> {
    private readonly options;
    private queue;
    constructor(options: JsonStoreOptions<TDoc>);
    get file(): string;
    read(): Promise<TDoc>;
    /**
     * Run one read-modify-write against the document and persist the result.
     * The mutator receives the current document and returns the replacement plus
     * a result to hand back to the caller.
     */
    mutate<R>(mutator: (doc: TDoc) => {
        doc: TDoc;
        result: R;
    } | Promise<{
        doc: TDoc;
        result: R;
    }>): Promise<R>;
    private readDetailed;
    /**
     * Move an unusable document out of the way. Failing to do so is fatal: the
     * alternative is a write that silently replaces it.
     */
    private quarantine;
    private empty;
    private write;
}
