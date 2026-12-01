/**
 * CHIPWAVE — tiny typed IndexedDB wrapper.
 *
 * Zero dependencies. Two stores: save states and user ROMs. Every
 * operation is wrapped so private-mode/blocked storage degrades to a
 * rejected promise instead of breaking the app (the emulator itself never
 * needs storage to run).
 */

const DB_NAME = "chipwave";
const DB_VERSION = 1;
export const STORE_SAVESTATES = "savestates";
export const STORE_USERROMS = "userroms";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SAVESTATES)) {
        db.createObjectStore(STORE_SAVESTATES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_USERROMS)) {
        db.createObjectStore(STORE_USERROMS, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const req = fn(t.objectStore(store));
        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
      }),
  );
}

export interface SavestateRecord {
  id: string;
  name: string;
  romId: string;
  romTitle: string;
  romHash: number;
  savedAt: number;
  version: number;
  snapshot: unknown;
}

export interface UserRomRecord {
  id: string;
  name: string;
  size: number;
  addedAt: number;
  bytesB64: string;
}

function b64encode(bytes: Uint8Array): string {
  let bin = "";
  for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
  return btoa(bin);
}

function b64decode(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) out[k] = bin.charCodeAt(k);
  return out;
}

export const saveStateStore = {
  put: (rec: SavestateRecord) => tx(STORE_SAVESTATES, "readwrite", (s) => s.put(rec)),
  all: (): Promise<SavestateRecord[]> =>
    tx<SavestateRecord[]>(STORE_SAVESTATES, "readonly", (s) => s.getAll()).then((rows) =>
      rows.sort((a, b) => b.savedAt - a.savedAt),
    ),
  remove: (id: string) => tx(STORE_SAVESTATES, "readwrite", (s) => s.delete(id)),
  clear: () => tx(STORE_SAVESTATES, "readwrite", (s) => s.clear()),
};

export const userRomStore = {
  put: (rec: UserRomRecord) => tx(STORE_USERROMS, "readwrite", (s) => s.put(rec)),
  all: (): Promise<UserRomRecord[]> =>
    tx<UserRomRecord[]>(STORE_USERROMS, "readonly", (s) => s.getAll()).then((rows) =>
      rows.sort((a, b) => b.addedAt - a.addedAt),
    ),
  remove: (id: string) => tx(STORE_USERROMS, "readwrite", (s) => s.delete(id)),
  clear: () => tx(STORE_USERROMS, "readwrite", (s) => s.clear()),
};

/** Serialize user ROM bytes into a record for storage. */
export function makeUserRomRecord(id: string, name: string, bytes: Uint8Array): UserRomRecord {
  return { id, name, size: bytes.length, addedAt: Date.now(), bytesB64: b64encode(bytes) };
}

export function userRomBytes(rec: UserRomRecord): Uint8Array {
  return b64decode(rec.bytesB64);
}

/** Nuke everything CHIPWAVE stored locally — the one-click panic button. */
export async function wipeAllLocalData(): Promise<void> {
  await Promise.all([saveStateStore.clear(), userRomStore.clear()]);
  try {
    const keys: string[] = [];
    for (let k = 0; k < localStorage.length; k++) {
      const key = localStorage.key(k);
      if (key && key.startsWith("chipwave.")) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    /* storage blocked — nothing to wipe */
  }
}
