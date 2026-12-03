/** A capture file as kept by a store: the raw text, so it can be re-parsed when the parser improves. */
export interface StoredFile {
  /** SHA-256 of the (decompressed) text: the same file added twice is stored once. */
  id: string;
  name: string;
  /** Bytes of the file as added (compressed size for .gz). */
  size: number;
  lastModified: number;
  addedAt: number;
  text: string;
}

/**
 * Where capture files live. IndexedDB in the browser for now; a backend can implement the same
 * interface (e.g. GET/PUT/DELETE /captures) without touching parsing, analysis or the UI.
 */
export interface CaptureStore {
  list(): Promise<StoredFile[]>;
  put(file: StoredFile): Promise<void>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}
