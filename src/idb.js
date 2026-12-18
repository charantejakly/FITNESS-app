// Minimalist zero-dependency IndexedDB wrapper for local attachment blobs
let activeDbName = "lean-mode-db";
const DB_VERSION = 1;
const STORE_NAME = "attachments";

export function setDbName(name) {
  activeDbName = name || "lean-mode-db";
}

export function getDbName() {
  return activeDbName;
}

function openDb() {
  return new Promise((resolve, reject) => {
    try {
      if (typeof indexedDB === "undefined") {
        resolve(null);
        return;
      }
      const req = indexedDB.open(activeDbName, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB."));
      req.onblocked = () => console.warn("IndexedDB open blocked by another open tab.");
    } catch (err) {
      reject(err);
    }
  });
}

export function countAttachmentReferences(photoId, entries) {
  if (!photoId || typeof photoId !== "string" || !Array.isArray(entries)) {
    return 0;
  }
  const cleanId = photoId.trim();
  let count = 0;
  for (const e of entries) {
    if (e && typeof e.photoId === "string" && e.photoId.trim() === cleanId) {
      count++;
    }
  }
  return count;
}

export async function deleteAttachmentIfUnreferenced(photoId, entries) {
  if (!photoId) return false;
  const count = countAttachmentReferences(photoId, entries);
  if (count > 0) {
    // Still referenced by one or more entries; do NOT delete
    return false;
  }
  return await deleteAttachment(photoId);
}

export async function saveAttachment(id, blobOrDataUrl, meta = {}) {
  if (!id || typeof id !== "string" || !id.trim()) {
    console.warn("IndexedDB saveAttachment failed: invalid id");
    return null;
  }
  if (!blobOrDataUrl) {
    console.warn("IndexedDB saveAttachment failed: missing data payload");
    return null;
  }
  try {
    const db = await openDb();
    if (!db) return null;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const cleanId = id.trim();
      const item = {
        id: cleanId,
        data: blobOrDataUrl,
        ...meta,
        updatedAt: meta.updatedAt || new Date().toISOString()
      };
      let resolved = false;
      const finish = (val) => {
        if (!resolved) {
          resolved = true;
          resolve(val);
        }
      };
      const req = store.put(item);
      req.onsuccess = () => finish(cleanId);
      req.onerror = () => {
        console.warn("IndexedDB saveAttachment failed:", req.error);
        finish(null);
      };
      tx.onabort = () => {
        console.warn("IndexedDB saveAttachment transaction aborted:", tx.error);
        finish(null);
      };
      tx.onerror = () => {
        console.warn("IndexedDB saveAttachment transaction error:", tx.error);
        finish(null);
      };
    });
  } catch (err) {
    console.warn("IndexedDB error in saveAttachment:", err);
    return null;
  }
}

export async function getAttachment(id) {
  if (!id || typeof id !== "string" || !id.trim()) return null;
  try {
    const db = await openDb();
    if (!db) return null;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id.trim());
      req.onsuccess = () => resolve(req.result ? req.result.data : null);
      req.onerror = () => {
        console.warn("IndexedDB getAttachment failed:", req.error);
        resolve(null);
      };
    });
  } catch (err) {
    console.warn("IndexedDB error in getAttachment:", err);
    return null;
  }
}

export async function deleteAttachment(id) {
  if (!id || typeof id !== "string" || !id.trim()) return false;
  try {
    const db = await openDb();
    if (!db) return false;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id.trim());
      req.onsuccess = () => resolve(true);
      req.onerror = () => {
        console.warn("IndexedDB deleteAttachment failed:", req.error);
        resolve(false);
      };
    });
  } catch (err) {
    console.warn("IndexedDB error in deleteAttachment:", err);
    return false;
  }
}

export async function getAllAttachmentIds() {
  try {
    const db = await openDb();
    if (!db) return [];
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => {
        console.warn("IndexedDB getAllAttachmentIds failed:", req.error);
        resolve([]);
      };
    });
  } catch (err) {
    console.warn("IndexedDB error in getAllAttachmentIds:", err);
    return [];
  }
}

export async function getAllAttachments() {
  try {
    const db = await openDb();
    if (!db) return {};
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const map = {};
        for (const item of (req.result || [])) {
          if (item && item.id) {
            map[item.id] = {
              id: item.id,
              data: item.data,
              entryName: typeof item.entryName === "string" ? item.entryName : "",
              updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : new Date().toISOString()
            };
          }
        }
        resolve(map);
      };
      req.onerror = () => {
        console.warn("IndexedDB getAllAttachments failed:", req.error);
        resolve({});
      };
    });
  } catch (err) {
    console.warn("IndexedDB error in getAllAttachments:", err);
    return {};
  }
}

export async function getAttachmentDiagnostics(entries = []) {
  try {
    const db = await openDb();
    if (!db) {
      return {
        isAvailable: false,
        totalAttachments: 0,
        referencedCount: 0,
        orphanedCount: 0,
        missingCount: 0,
        referencedIds: [],
        orphanedIds: [],
        missingIds: []
      };
    }
    const allStoredKeys = await getAllAttachmentIds();
    const storedKeySet = new Set(allStoredKeys);

    const referencedIdSet = new Set();
    if (Array.isArray(entries)) {
      for (const e of entries) {
        if (e && typeof e.photoId === "string" && e.photoId.trim()) {
          referencedIdSet.add(e.photoId.trim());
        }
      }
    }

    const referencedIds = [];
    const missingIds = [];
    for (const refId of referencedIdSet) {
      if (storedKeySet.has(refId)) {
        referencedIds.push(refId);
      } else {
        missingIds.push(refId);
      }
    }

    const orphanedIds = [];
    for (const storedId of allStoredKeys) {
      if (!referencedIdSet.has(storedId)) {
        orphanedIds.push(storedId);
      }
    }

    return {
      isAvailable: true,
      totalAttachments: allStoredKeys.length,
      referencedCount: referencedIds.length,
      orphanedCount: orphanedIds.length,
      missingCount: missingIds.length,
      referencedIds,
      orphanedIds,
      missingIds
    };
  } catch (err) {
    console.warn("IndexedDB error in getAttachmentDiagnostics:", err);
    return {
      isAvailable: false,
      error: err.message,
      totalAttachments: 0,
      referencedCount: 0,
      orphanedCount: 0,
      missingCount: 0,
      referencedIds: [],
      orphanedIds: [],
      missingIds: []
    };
  }
}

export async function importAttachments(attachmentsMap) {
  if (!attachmentsMap || typeof attachmentsMap !== "object" || Array.isArray(attachmentsMap)) {
    return { success: true, count: 0 };
  }
  const entries = Object.entries(attachmentsMap);
  if (entries.length === 0) {
    return { success: true, count: 0 };
  }

  let db;
  try {
    db = await openDb();
  } catch (err) {
    return { success: false, error: err?.message || "Failed to open IndexedDB." };
  }
  if (!db) {
    return { success: false, error: "IndexedDB is not available." };
  }

  // 1. Preflight read phase to detect conflicts
  let existingItems;
  try {
    existingItems = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error || new Error("Failed to read existing IndexedDB attachments."));
      tx.onabort = () => reject(tx.error || new Error("Preflight read transaction aborted."));
    });
  } catch (err) {
    return { success: false, error: err?.message || "Failed to inspect existing IndexedDB attachments." };
  }

  const existingMap = new Map();
  for (const it of existingItems) {
    if (it && it.id) existingMap.set(it.id, it);
  }

  const toInsert = [];
  for (const [key, item] of entries) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { success: false, error: `Invalid attachment payload for key '${key}'.` };
    }
    const id = item.id ? String(item.id).trim() : String(key).trim();
    if (!id) {
      return { success: false, error: `Attachment record missing valid string id for key '${key}'.` };
    }
    if (typeof item.data !== "string" || !item.data.startsWith("data:image/")) {
      return { success: false, error: `Attachment '${id}' has invalid data URL payload.` };
    }

    if (existingMap.has(id)) {
      const existing = existingMap.get(id);
      if (existing.data !== item.data) {
        return {
          success: false,
          conflict: true,
          error: `Attachment ID conflict: attachment '${id}' already exists with different image content.`
        };
      }
      // Content matches: idempotent no-op for this ID
      continue;
    }

    toInsert.push({
      id,
      data: item.data,
      entryName: typeof item.entryName === "string" ? item.entryName : "",
      updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : new Date().toISOString()
    });
  }

  if (toInsert.length === 0) {
    return { success: true, count: 0 };
  }

  // 2. Transactional batch write in one readwrite transaction
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);

    tx.oncomplete = () => {
      resolve({ success: true, count: toInsert.length });
    };
    tx.onerror = () => {
      resolve({ success: false, error: tx.error ? tx.error.message : "Transaction failed" });
    };
    tx.onabort = () => {
      resolve({ success: false, error: "Transaction aborted" });
    };

    for (const record of toInsert) {
      store.put(record);
    }
  });
}

/**
 * Safely deletes orphaned attachment IDs after rechecking live references
 * immediately prior to each deletion. Handles partial failures gracefully.
 */
export async function cleanupOrphanedAttachments(
  orphanIds = [],
  getCurrentEntriesFn = () => [],
  { countRefsFn = countAttachmentReferences, deleteFn = deleteAttachment } = {}
) {
  const deletedIds = [];
  const skippedReferencedIds = [];
  const failedIds = [];

  for (const rawId of Array.isArray(orphanIds) ? orphanIds : []) {
    const id = typeof rawId === "string" ? rawId.trim() : "";
    if (!id) continue;
    const currentEntries = typeof getCurrentEntriesFn === "function" ? getCurrentEntriesFn() : [];
    const refs = countRefsFn(id, currentEntries);
    if (refs > 0) {
      skippedReferencedIds.push(id);
      continue;
    }
    try {
      const ok = await deleteFn(id);
      if (ok) {
        deletedIds.push(id);
      } else {
        failedIds.push(id);
      }
    } catch {
      failedIds.push(id);
    }
  }

  return { deletedIds, skippedReferencedIds, failedIds };
}

