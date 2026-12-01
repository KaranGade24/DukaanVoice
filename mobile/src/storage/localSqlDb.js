const DB_NAME = "dukaanvoice_local_sql_v1";
const DB_VERSION = 1;
const MAX_STORAGE_BYTES = 50 * 1024 * 1024;
const TARGET_AFTER_EVICTION_BYTES = 42 * 1024 * 1024;

const ENTITY_TABLES = [
  "products",
  "categories",
  "stock_movements",
  "stock_alerts",
  "customers",
  "sales",
  "suppliers",
  "purchases",
  "supplier_payments",
  "voice_conversations",
];

const EVICTION_ORDER = [
  "snapshots",
  "voice_conversations",
  "stock_movements",
  "supplier_payments",
  "purchases",
  "sales",
  "stock_alerts",
  "customers",
  "suppliers",
  "products",
  "categories",
];

const hasNativeBridge = () => {
  try {
    return Boolean(
      globalThis.DukaanLocalSql &&
        typeof globalThis.DukaanLocalSql.isAvailable === "function" &&
        globalThis.DukaanLocalSql.isAvailable(),
    );
  } catch {
    return false;
  }
};

const utf8ByteLength = (str) => {
  if (!str) return 0;
  try {
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(str).length;
    }
  } catch {
    // ignore
  }
  return str.length * 2;
};

// Lightweight memory fallback only when neither Android SQLite nor IndexedDB exists
const fallbackStores = new Map();
const getFallbackStore = (name) => {
  if (!fallbackStores.has(name)) fallbackStores.set(name, new Map());
  return fallbackStores.get(name);
};

let dbPromise = null;

const openIdb = () => {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        for (const table of ENTITY_TABLES) {
          if (!db.objectStoreNames.contains(table)) {
            const store = db.createObjectStore(table, {
              keyPath: ["shopId", "id"],
            });
            store.createIndex("by_shop", "shopId", { unique: false });
          }
        }
        if (!db.objectStoreNames.contains("snapshots")) {
          const store = db.createObjectStore("snapshots", {
            keyPath: ["shopId", "key"],
          });
          store.createIndex("by_shop", "shopId", { unique: false });
        }
        if (!db.objectStoreNames.contains("sync_state")) {
          const store = db.createObjectStore("sync_state", {
            keyPath: ["shopId", "section"],
          });
          store.createIndex("by_shop", "shopId", { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
};

const idbGetAllForShop = async (db, storeName, shopId) =>
  new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, "readonly");
      const store = tx.objectStore(storeName);
      const req = shopId
        ? store.index("by_shop").getAll(shopId)
        : store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });

const idbGetOne = async (db, storeName, key) =>
  new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

const idbRunWrite = async (db, storeNames, fn) =>
  new Promise((resolve) => {
    try {
      const tx = db.transaction(storeNames, "readwrite");
      fn(tx);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });

const matchesFilters = (record, table, filters = {}) => {
  const cols = record.cols || {};
  const payload = record.payload || {};
  if (filters.dateFrom && (cols.date_key || "") < filters.dateFrom) return false;
  if (filters.dateTo && (cols.date_key || "") > filters.dateTo) return false;
  if (filters.hasBalance && Number(cols.outstanding_balance || 0) <= 0) {
    return false;
  }
  if (filters.eq) {
    for (const [k, v] of Object.entries(filters.eq)) {
      if (v === undefined || v === null || v === "") continue;
      if (String(cols[k] ?? "") !== String(v)) return false;
    }
  }
  const search = String(filters.search || "").trim().toLowerCase();
  if (search) {
    let hay = "";
    if (table === "products") {
      hay = `${cols.name || ""} ${cols.sku || ""} ${cols.barcode || ""}`;
    } else if (table === "categories") {
      hay = `${cols.name || ""}`;
    } else if (table === "customers") {
      hay = `${cols.name || ""} ${cols.phone || ""}`;
    } else if (table === "sales") {
      hay = `${cols.sale_number || ""} ${cols.customer_name || ""} ${(payload.itemNames || []).join(" ")}`;
    } else if (table === "suppliers") {
      hay = `${cols.supplier_name || ""} ${cols.phone_number || ""} ${payload.businessName || ""}`;
    } else if (table === "purchases") {
      hay = `${cols.purchase_reference || ""} ${payload.supplierInvoiceNumber || ""} ${payload.supplier?.supplierName || ""}`;
    } else {
      hay = JSON.stringify(payload);
    }
    if (!hay.toLowerCase().includes(search)) return false;
  }
  return true;
};

const sortRecords = (records, table, orderBy) => {
  const copy = [...records];
  const cmpStr = (a, b) =>
    String(a || "").localeCompare(String(b || ""), undefined, {
      sensitivity: "base",
    });
  copy.sort((a, b) => {
    const ca = a.cols || {};
    const cb = b.cols || {};
    if (orderBy === "name_asc") return cmpStr(ca.name, cb.name);
    if (orderBy === "name_desc") return cmpStr(cb.name, ca.name);
    if (orderBy === "updated_desc") return (b.updatedAt || 0) - (a.updatedAt || 0);
    if (orderBy === "created_desc")
      return (cb.created_at_ts || 0) - (ca.created_at_ts || 0);
    if (orderBy === "quantity_asc")
      return Number(ca.quantity || 0) - Number(cb.quantity || 0);

    switch (table) {
      case "products":
      case "categories":
        return cmpStr(ca.name, cb.name);
      case "customers": {
        const diff =
          Number(cb.outstanding_balance || 0) -
          Number(ca.outstanding_balance || 0);
        return diff !== 0 ? diff : cmpStr(ca.name, cb.name);
      }
      case "sales":
      case "stock_movements":
        return (cb.created_at_ts || 0) - (ca.created_at_ts || 0);
      case "suppliers":
        return cmpStr(ca.supplier_name, cb.supplier_name);
      case "purchases":
        return (cb.purchase_date_ts || 0) - (ca.purchase_date_ts || 0);
      case "supplier_payments":
        return (cb.payment_date_ts || 0) - (ca.payment_date_ts || 0);
      case "voice_conversations":
        return (cb.updated_at_ts || 0) - (ca.updated_at_ts || 0);
      case "stock_alerts":
        return Number(ca.quantity || 0) - Number(cb.quantity || 0);
      default:
        return 0;
    }
  });
  return copy;
};

const enforceIdbStorageCap = async (db) => {
  let total = 0;
  const allByTable = {};
  for (const table of EVICTION_ORDER) {
    const rows = await idbGetAllForShop(db, table, null);
    allByTable[table] = rows;
    for (const row of rows) {
      total += row.payloadBytes || 0;
    }
  }
  if (total <= MAX_STORAGE_BYTES) return;

  for (const table of EVICTION_ORDER) {
    if (total <= TARGET_AFTER_EVICTION_BYTES) break;
    const rows = (allByTable[table] || [])
      .filter((row) => !(table === "snapshots" && row.kind === "core_summary"))
      .sort((a, b) => (a.accessedAt || 0) - (b.accessedAt || 0));

    const toDelete = [];
    for (const row of rows) {
      if (total <= TARGET_AFTER_EVICTION_BYTES) break;
      toDelete.push(
        table === "snapshots" ? [row.shopId, row.key] : [row.shopId, row.id],
      );
      total -= row.payloadBytes || 0;
    }
    if (toDelete.length) {
      await idbRunWrite(db, [table], (tx) => {
        const store = tx.objectStore(table);
        for (const key of toDelete) store.delete(key);
      });
    }
  }
};

const buildNormalizedRowEntries = (rows) => {
  const deduped = new Map();
  for (const row of rows || []) {
    if (!row || !row.id || !row.payload) continue;
    const id = String(row.id);
    const payloadJson = JSON.stringify(row.payload);
    const payloadBytes = utf8ByteLength(payloadJson);
    if (payloadBytes > MAX_STORAGE_BYTES) continue;
    deduped.set(id, {
      id,
      cols: row.cols || {},
      payload: row.payload,
      payloadJson,
      payloadBytes,
    });
  }
  return Array.from(deduped.values());
};

export const localSqlDb = {
  MAX_STORAGE_BYTES,

  isNativeSqlite() {
    return hasNativeBridge();
  },

  async queryRows(
    table,
    shopId,
    { filters = {}, orderBy = "", limit = 100, offset = 0 } = {},
  ) {
    if (!shopId) return { items: [], total: 0 };

    if (hasNativeBridge()) {
      try {
        const raw = globalThis.DukaanLocalSql.queryRows(
          table,
          String(shopId),
          JSON.stringify(filters || {}),
          orderBy || "",
          Number(limit) || 100,
          Number(offset) || 0,
        );
        return JSON.parse(raw || '{"items":[],"total":0}');
      } catch {
        return { items: [], total: 0 };
      }
    }

    const db = await openIdb();
    let rows;
    if (db) {
      rows = await idbGetAllForShop(db, table, String(shopId));
    } else {
      const store = getFallbackStore(table);
      rows = Array.from(store.values()).filter(
        (r) => r.shopId === String(shopId),
      );
    }

    const filtered = rows.filter((row) => matchesFilters(row, table, filters));
    const sorted = sortRecords(filtered, table, orderBy);
    const start = Math.max(0, Number(offset) || 0);
    const end = start + Math.max(1, Number(limit) || 100);
    return {
      items: sorted.slice(start, end).map((row) => row.payload),
      total: sorted.length,
    };
  },

  async upsertRows(table, shopId, rows) {
    if (!shopId) return false;
    const entries = buildNormalizedRowEntries(rows);
    if (!entries.length) return true;

    if (hasNativeBridge()) {
      const nativePayload = entries.map((e) => ({
        id: e.id,
        cols: e.cols,
        payloadJson: e.payloadJson,
      }));
      return Boolean(
        globalThis.DukaanLocalSql.upsertRows(
          table,
          String(shopId),
          JSON.stringify(nativePayload),
        ),
      );
    }

    const now = Date.now();
    const db = await openIdb();
    if (db) {
      const ok = await idbRunWrite(db, [table], (tx) => {
        const store = tx.objectStore(table);
        for (const e of entries) {
          store.put({
            shopId: String(shopId),
            id: e.id,
            cols: e.cols,
            payload: e.payload,
            payloadBytes: e.payloadBytes,
            updatedAt: now,
            accessedAt: now,
          });
        }
      });
      await enforceIdbStorageCap(db);
      return ok;
    }

    const store = getFallbackStore(table);
    for (const e of entries) {
      store.set(`${shopId}:${e.id}`, {
        shopId: String(shopId),
        id: e.id,
        cols: e.cols,
        payload: e.payload,
        payloadBytes: e.payloadBytes,
        updatedAt: now,
        accessedAt: now,
      });
    }
    return true;
  },

  async replaceSectionRows(table, shopId, rows, section, meta = {}) {
    if (!shopId) return false;
    const entries = buildNormalizedRowEntries(rows);
    const metaJson = JSON.stringify(meta || {});

    if (hasNativeBridge()) {
      const nativePayload = entries.map((e) => ({
        id: e.id,
        cols: e.cols,
        payloadJson: e.payloadJson,
      }));
      return Boolean(
        globalThis.DukaanLocalSql.replaceSectionRows(
          table,
          String(shopId),
          JSON.stringify(nativePayload),
          section || "",
          metaJson,
        ),
      );
    }

    const now = Date.now();
    const db = await openIdb();
    if (db) {
      const existing = await idbGetAllForShop(db, table, String(shopId));
      const stores = section ? [table, "sync_state"] : [table];
      const ok = await idbRunWrite(db, stores, (tx) => {
        const store = tx.objectStore(table);
        for (const oldRow of existing) {
          store.delete([String(shopId), oldRow.id]);
        }
        for (const e of entries) {
          store.put({
            shopId: String(shopId),
            id: e.id,
            cols: e.cols,
            payload: e.payload,
            payloadBytes: e.payloadBytes,
            updatedAt: now,
            accessedAt: now,
          });
        }
        if (section) {
          tx.objectStore("sync_state").put({
            shopId: String(shopId),
            section,
            hydrated: true,
            syncedAt: now,
            meta: meta || {},
          });
        }
      });
      await enforceIdbStorageCap(db);
      return ok;
    }

    const store = getFallbackStore(table);
    for (const key of Array.from(store.keys())) {
      if (key.startsWith(`${shopId}:`)) store.delete(key);
    }
    for (const e of entries) {
      store.set(`${shopId}:${e.id}`, {
        shopId: String(shopId),
        id: e.id,
        cols: e.cols,
        payload: e.payload,
        payloadBytes: e.payloadBytes,
        updatedAt: now,
        accessedAt: now,
      });
    }
    if (section) {
      getFallbackStore("sync_state").set(`${shopId}:${section}`, {
        shopId: String(shopId),
        section,
        hydrated: true,
        syncedAt: now,
        meta: meta || {},
      });
    }
    return true;
  },

  async deleteRows(table, shopId, ids) {
    if (!shopId || !ids?.length) return true;
    const cleanIds = Array.from(new Set(ids.map(String)));

    if (hasNativeBridge()) {
      return Boolean(
        globalThis.DukaanLocalSql.deleteRows(
          table,
          String(shopId),
          JSON.stringify(cleanIds),
        ),
      );
    }

    const db = await openIdb();
    if (db) {
      return idbRunWrite(db, [table], (tx) => {
        const store = tx.objectStore(table);
        for (const id of cleanIds) {
          store.delete([String(shopId), id]);
        }
      });
    }

    const store = getFallbackStore(table);
    for (const id of cleanIds) store.delete(`${shopId}:${id}`);
    return true;
  },

  async getSnapshot(shopId, key) {
    if (!shopId || !key) return null;

    if (hasNativeBridge()) {
      const raw = globalThis.DukaanLocalSql.getSnapshot(String(shopId), key);
      if (!raw) return null;
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    }

    const db = await openIdb();
    if (db) {
      const record = await idbGetOne(db, "snapshots", [String(shopId), key]);
      if (!record) return null;
      idbRunWrite(db, ["snapshots"], (tx) => {
        tx.objectStore("snapshots").put({
          ...record,
          accessedAt: Date.now(),
        });
      });
      return record.payload ?? null;
    }

    const record = getFallbackStore("snapshots").get(`${shopId}:${key}`);
    return record ? record.payload : null;
  },

  async putSnapshot(shopId, key, kind, value) {
    if (!shopId || !key || value === undefined) return false;
    const payloadJson = JSON.stringify(value);
    const payloadBytes = utf8ByteLength(payloadJson);
    if (payloadBytes > MAX_STORAGE_BYTES) return false;

    if (hasNativeBridge()) {
      return Boolean(
        globalThis.DukaanLocalSql.putSnapshot(
          String(shopId),
          key,
          kind || "detail",
          payloadJson,
        ),
      );
    }

    const now = Date.now();
    const db = await openIdb();
    if (db) {
      const ok = await idbRunWrite(db, ["snapshots"], (tx) => {
        tx.objectStore("snapshots").put({
          shopId: String(shopId),
          key,
          kind: kind || "detail",
          payload: value,
          payloadBytes,
          updatedAt: now,
          accessedAt: now,
        });
      });
      await enforceIdbStorageCap(db);
      return ok;
    }

    getFallbackStore("snapshots").set(`${shopId}:${key}`, {
      shopId: String(shopId),
      key,
      kind: kind || "detail",
      payload: value,
      payloadBytes,
      updatedAt: now,
      accessedAt: now,
    });
    return true;
  },

  async deleteSnapshotsByPrefix(shopId, prefix) {
    if (!shopId || !prefix) return true;

    if (hasNativeBridge()) {
      return Boolean(
        globalThis.DukaanLocalSql.deleteSnapshotsByPrefix(
          String(shopId),
          prefix,
        ),
      );
    }

    const db = await openIdb();
    if (db) {
      const rows = await idbGetAllForShop(db, "snapshots", String(shopId));
      const matching = rows.filter((r) => String(r.key).startsWith(prefix));
      if (!matching.length) return true;
      return idbRunWrite(db, ["snapshots"], (tx) => {
        const store = tx.objectStore("snapshots");
        for (const r of matching) store.delete([String(shopId), r.key]);
      });
    }

    const store = getFallbackStore("snapshots");
    for (const k of Array.from(store.keys())) {
      if (k.startsWith(`${shopId}:${prefix}`)) store.delete(k);
    }
    return true;
  },

  async getSyncState(shopId, section) {
    if (!shopId || !section) return null;

    if (hasNativeBridge()) {
      const raw = globalThis.DukaanLocalSql.getSyncState(
        String(shopId),
        section,
      );
      if (!raw) return null;
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    }

    const db = await openIdb();
    if (db) {
      return idbGetOne(db, "sync_state", [String(shopId), section]);
    }

    return getFallbackStore("sync_state").get(`${shopId}:${section}`) || null;
  },

  async setSyncState(shopId, section, hydrated, meta = {}) {
    if (!shopId || !section) return false;

    if (hasNativeBridge()) {
      return Boolean(
        globalThis.DukaanLocalSql.setSyncState(
          String(shopId),
          section,
          Boolean(hydrated),
          JSON.stringify(meta || {}),
        ),
      );
    }

    const now = Date.now();
    const db = await openIdb();
    if (db) {
      return idbRunWrite(db, ["sync_state"], (tx) => {
        tx.objectStore("sync_state").put({
          shopId: String(shopId),
          section,
          hydrated: Boolean(hydrated),
          syncedAt: now,
          meta: meta || {},
        });
      });
    }

    getFallbackStore("sync_state").set(`${shopId}:${section}`, {
      shopId: String(shopId),
      section,
      hydrated: Boolean(hydrated),
      syncedAt: now,
      meta: meta || {},
    });
    return true;
  },

  async clearShop(shopId) {
    if (!shopId) return true;

    if (hasNativeBridge()) {
      return Boolean(globalThis.DukaanLocalSql.clearShop(String(shopId)));
    }

    const allStores = [...ENTITY_TABLES, "snapshots", "sync_state"];
    const db = await openIdb();
    if (db) {
      for (const storeName of allStores) {
        const rows = await idbGetAllForShop(db, storeName, String(shopId));
        if (!rows.length) continue;
        await idbRunWrite(db, [storeName], (tx) => {
          const store = tx.objectStore(storeName);
          for (const row of rows) {
            const k =
              storeName === "snapshots"
                ? [row.shopId, row.key]
                : storeName === "sync_state"
                  ? [row.shopId, row.section]
                  : [row.shopId, row.id];
            store.delete(k);
          }
        });
      }
      return true;
    }

    for (const storeName of allStores) {
      const store = getFallbackStore(storeName);
      for (const k of Array.from(store.keys())) {
        if (k.startsWith(`${shopId}:`)) store.delete(k);
      }
    }
    return true;
  },

  async getStorageStats(shopId) {
    if (hasNativeBridge()) {
      try {
        return JSON.parse(
          globalThis.DukaanLocalSql.getStorageStats(String(shopId || "")),
        );
      } catch {
        return { payloadBytes: 0, maxBytes: MAX_STORAGE_BYTES };
      }
    }

    const db = await openIdb();
    if (!db) return { payloadBytes: 0, maxBytes: MAX_STORAGE_BYTES };
    let payloadBytes = 0;
    for (const table of EVICTION_ORDER) {
      const rows = await idbGetAllForShop(db, table, null);
      for (const row of rows) payloadBytes += row.payloadBytes || 0;
    }
    return { payloadBytes, maxBytes: MAX_STORAGE_BYTES };
  },
};

export default localSqlDb;
