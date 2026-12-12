"use client";
// IndexedDB: offline Council drafts, a queue of creates made offline, and a read-only
// cache of Vault + Council history so they stay viewable without a connection.

const DB_NAME = "kai";
const DB_VERSION = 1;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of ["drafts", "cache"]) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
      if (!db.objectStoreNames.contains("queue")) db.createObjectStore("queue", { autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const r = fn(db.transaction(store, mode).objectStore(store));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export interface CouncilDraft {
  question: string;
  link: string;
  goal: string;
  saved_at: string;
}

export const drafts = {
  get: (key: string) => tx<CouncilDraft | undefined>("drafts", "readonly", (s) => s.get(key)),
  set: (key: string, v: CouncilDraft) => tx<IDBValidKey>("drafts", "readwrite", (s) => s.put(v, key)),
  clear: (key: string) => tx<undefined>("drafts", "readwrite", (s) => s.delete(key)),
};

export interface QueuedCreate {
  path: "/api/council/create";
  body: { question: string; link: string | null; goal: string };
  queued_at: string;
}

export const queue = {
  add: (v: QueuedCreate) => tx<IDBValidKey>("queue", "readwrite", (s) => s.add(v)),
  all: async (): Promise<Array<{ key: IDBValidKey; value: QueuedCreate }>> => {
    const [keys, values] = await Promise.all([
      tx<IDBValidKey[]>("queue", "readonly", (s) => s.getAllKeys()),
      tx<QueuedCreate[]>("queue", "readonly", (s) => s.getAll()),
    ]);
    return keys.map((key, i) => ({ key, value: values[i] as QueuedCreate }));
  },
  remove: (key: IDBValidKey) => tx<undefined>("queue", "readwrite", (s) => s.delete(key)),
};

export const readCache = {
  get: <T>(path: string) => tx<T | undefined>("cache", "readonly", (s) => s.get(path)),
  set: (path: string, v: unknown) => tx<IDBValidKey>("cache", "readwrite", (s) => s.put(v, path)),
  clear: () => tx<undefined>("cache", "readwrite", (s) => s.clear()),
};
