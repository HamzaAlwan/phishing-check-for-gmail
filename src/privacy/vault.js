// Seals records with one non-extractable AES-GCM key kept in IndexedDB. Only the background worker imports this file,
// so there is one key cache. The key is not loaded, loading (`keyPromise` set), loaded, or failed to load (the cache
// is cleared, so the next call tries again). The first `seal` or `unseal` creates the key when IndexedDB has none.
// A lost key (IndexedDB cleared) makes every sealed record unreadable: `unseal` then throws UnreadableRecordError.
// A caller that replaces an unreadable record (as src/privacy/trusted.js does for the trusted list) must tell that
// error apart from key-load and IndexedDB errors, which pass through unchanged and must not cause a replacement.
const databaseName = "gpc-private-keys";
const storeName = "keys";
let keyPromise;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function loadKey() {
  const candidate = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, "readwrite");
      const store = transaction.objectStore(storeName);
      const request = store.get("encryption");
      let key;
      request.onsuccess = () => {
        key = request.result ?? candidate;
        if (!request.result) store.add(candidate, "encryption");
      };
      transaction.oncomplete = () => resolve(key);
      transaction.onabort = () => reject(transaction.error ?? new Error("Encrypted storage is unavailable."));
    });
  } finally {
    db.close();
  }
}

function encryptionKey() {
  keyPromise ??= loadKey().catch((error) => {
    keyPromise = undefined;
    throw error;
  });
  return keyPromise;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

function parameters(purpose, iv) {
  return { name: "AES-GCM", iv, additionalData: encoder.encode("gpc:v1:" + purpose) };
}

export async function seal(value, purpose) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = encoder.encode(JSON.stringify(value));
  try {
    const ciphertext = await crypto.subtle.encrypt(parameters(purpose, iv), await encryptionKey(), data);
    return { v: 1, iv: Array.from(iv), ciphertext: Array.from(new Uint8Array(ciphertext)) };
  } finally {
    data.fill(0);
  }
}

export function isSealed(data) {
  return (
    data?.v === 1 &&
    Array.isArray(data.iv) &&
    data.iv.length === 12 &&
    Array.isArray(data.ciphertext) &&
    data.ciphertext.length >= 16
  );
}

// Raised only when the record itself cannot be read. Key-load and IndexedDB errors are not wrapped.
export class UnreadableRecordError extends Error {
  constructor() {
    super("The encrypted record cannot be read.");
    this.name = "UnreadableRecordError";
  }
}

export async function unseal(data, purpose) {
  if (!isSealed(data)) throw new UnreadableRecordError();
  const key = await encryptionKey();
  let plaintext;
  try {
    plaintext = new Uint8Array(
      await crypto.subtle.decrypt(parameters(purpose, Uint8Array.from(data.iv)), key, Uint8Array.from(data.ciphertext)),
    );
  } catch {
    throw new UnreadableRecordError();
  }
  try {
    return JSON.parse(decoder.decode(plaintext));
  } catch {
    throw new UnreadableRecordError();
  } finally {
    plaintext.fill(0);
  }
}
