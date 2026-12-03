import type { CaptureStore, StoredFile } from './types';

const DB_NAME = 'wardriving';
const DB_VERSION = 1;
const STORE = 'captures';

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function open(): Promise<IDBDatabase> {
  const r = indexedDB.open(DB_NAME, DB_VERSION);
  r.onupgradeneeded = () => {
    if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'id' });
  };
  return request(r);
}

export class IndexedDbStore implements CaptureStore {
  private db = open();

  async list(): Promise<StoredFile[]> {
    const db = await this.db;
    const files = await request(db.transaction(STORE).objectStore(STORE).getAll() as IDBRequest<StoredFile[]>);
    return files.sort((a, b) => a.addedAt - b.addedAt || a.name.localeCompare(b.name));
  }

  async put(file: StoredFile): Promise<void> {
    const tx = (await this.db).transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(file);
    return done(tx);
  }

  async remove(id: string): Promise<void> {
    const tx = (await this.db).transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    return done(tx);
  }

  async clear(): Promise<void> {
    const tx = (await this.db).transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    return done(tx);
  }
}
