/**
 * Sortable, collision-resistant id: `<prefix>_<time36><random>`.
 * The time prefix keeps insertion order readable without a separate index.
 */
export declare function newId(prefix: string, now?: number): string;
