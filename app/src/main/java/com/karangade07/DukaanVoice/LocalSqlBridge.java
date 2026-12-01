package com.karangade07.DukaanVoice;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.database.sqlite.SQLiteStatement;
import android.util.Log;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

public class LocalSqlBridge extends SQLiteOpenHelper {

    private static final String TAG = "DukaanLocalSql";
    private static final String DB_NAME = "dukaanvoice_cache.db";
    private static final int DB_VERSION = 1;
    private static final long MAX_STORAGE_BYTES = 50L * 1024L * 1024L; // 50 MB hard cap
    private static final long TARGET_AFTER_EVICTION_BYTES = 42L * 1024L * 1024L;

    private static final Set<String> ENTITY_TABLES = new HashSet<>(Arrays.asList(
        "products",
        "categories",
        "stock_movements",
        "stock_alerts",
        "customers",
        "sales",
        "suppliers",
        "purchases",
        "supplier_payments",
        "voice_conversations"
    ));

    private static final List<String> EVICTION_TABLES = Arrays.asList(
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
        "categories"
    );

    private static final Map<String, List<String>> TABLE_COLUMNS = new HashMap<>();
    private static final Map<String, Set<String>> FILTERABLE_COLUMNS = new HashMap<>();

    static {
        TABLE_COLUMNS.put("products", Arrays.asList(
            "category_id", "stock_status", "name", "sku", "barcode", "is_active", "quantity", "selling_price", "purchase_price", "minimum_stock"
        ));
        TABLE_COLUMNS.put("categories", Arrays.asList(
            "name", "is_active", "product_count"
        ));
        TABLE_COLUMNS.put("stock_movements", Arrays.asList(
            "product_id", "created_at_ts"
        ));
        TABLE_COLUMNS.put("stock_alerts", Arrays.asList(
            "stock_status", "quantity"
        ));
        TABLE_COLUMNS.put("customers", Arrays.asList(
            "name", "phone", "outstanding_balance"
        ));
        TABLE_COLUMNS.put("sales", Arrays.asList(
            "sale_number", "customer_id", "customer_name", "payment_method", "balance_due", "created_at_ts", "date_key"
        ));
        TABLE_COLUMNS.put("suppliers", Arrays.asList(
            "supplier_name", "phone_number", "is_active", "outstanding_balance"
        ));
        TABLE_COLUMNS.put("purchases", Arrays.asList(
            "supplier_id", "payment_status", "status", "purchase_reference", "purchase_date_ts", "date_key"
        ));
        TABLE_COLUMNS.put("supplier_payments", Arrays.asList(
            "supplier_id", "purchase_id", "payment_method", "payment_date_ts", "date_key"
        ));
        TABLE_COLUMNS.put("voice_conversations", Arrays.asList(
            "title", "updated_at_ts"
        ));

        for (Map.Entry<String, List<String>> entry : TABLE_COLUMNS.entrySet()) {
            FILTERABLE_COLUMNS.put(entry.getKey(), new HashSet<>(entry.getValue()));
        }
    }

    private final Context appContext;
    private final Object dbLock = new Object();

    public LocalSqlBridge(Context context) {
        super(context.getApplicationContext(), DB_NAME, null, DB_VERSION);
        this.appContext = context.getApplicationContext();
    }

    @Override
    public void onConfigure(SQLiteDatabase db) {
        super.onConfigure(db);
        db.enableWriteAheadLogging();
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS products (" +
                "shop_id TEXT NOT NULL, id TEXT NOT NULL, category_id TEXT, stock_status TEXT, " +
                "name TEXT, sku TEXT, barcode TEXT, is_active INTEGER DEFAULT 1, " +
                "quantity REAL DEFAULT 0, selling_price REAL DEFAULT 0, purchase_price REAL DEFAULT 0, minimum_stock REAL DEFAULT 0, " +
                "updated_at INTEGER NOT NULL, accessed_at INTEGER NOT NULL, payload_bytes INTEGER NOT NULL, payload TEXT NOT NULL, " +
                "PRIMARY KEY (shop_id, id)" +
            ")"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_products_filter ON products (shop_id, category_id, stock_status, name)");
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_products_sku ON products (shop_id, sku)");
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_products_barcode ON products (shop_id, barcode)");

        db.execSQL(
            "CREATE TABLE IF NOT EXISTS categories (" +
                "shop_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT, is_active INTEGER DEFAULT 1, product_count INTEGER DEFAULT 0, " +
                "updated_at INTEGER NOT NULL, accessed_at INTEGER NOT NULL, payload_bytes INTEGER NOT NULL, payload TEXT NOT NULL, " +
                "PRIMARY KEY (shop_id, id)" +
            ")"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_categories_filter ON categories (shop_id, is_active, name)");

        db.execSQL(
            "CREATE TABLE IF NOT EXISTS stock_movements (" +
                "shop_id TEXT NOT NULL, id TEXT NOT NULL, product_id TEXT, created_at_ts INTEGER DEFAULT 0, " +
                "updated_at INTEGER NOT NULL, accessed_at INTEGER NOT NULL, payload_bytes INTEGER NOT NULL, payload TEXT NOT NULL, " +
                "PRIMARY KEY (shop_id, id)" +
            ")"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_movements_filter ON stock_movements (shop_id, product_id, created_at_ts DESC)");

        db.execSQL(
            "CREATE TABLE IF NOT EXISTS stock_alerts (" +
                "shop_id TEXT NOT NULL, id TEXT NOT NULL, stock_status TEXT, quantity REAL DEFAULT 0, " +
                "updated_at INTEGER NOT NULL, accessed_at INTEGER NOT NULL, payload_bytes INTEGER NOT NULL, payload TEXT NOT NULL, " +
                "PRIMARY KEY (shop_id, id)" +
            ")"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_alerts_filter ON stock_alerts (shop_id, stock_status, quantity)");

        db.execSQL(
            "CREATE TABLE IF NOT EXISTS customers (" +
                "shop_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT, phone TEXT, outstanding_balance REAL DEFAULT 0, " +
                "updated_at INTEGER NOT NULL, accessed_at INTEGER NOT NULL, payload_bytes INTEGER NOT NULL, payload TEXT NOT NULL, " +
                "PRIMARY KEY (shop_id, id)" +
            ")"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_customers_filter ON customers (shop_id, outstanding_balance DESC, name)");

        db.execSQL(
            "CREATE TABLE IF NOT EXISTS sales (" +
                "shop_id TEXT NOT NULL, id TEXT NOT NULL, sale_number TEXT, customer_id TEXT, customer_name TEXT, " +
                "payment_method TEXT, balance_due REAL DEFAULT 0, created_at_ts INTEGER DEFAULT 0, date_key TEXT, " +
                "updated_at INTEGER NOT NULL, accessed_at INTEGER NOT NULL, payload_bytes INTEGER NOT NULL, payload TEXT NOT NULL, " +
                "PRIMARY KEY (shop_id, id)" +
            ")"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_sales_filter ON sales (shop_id, date_key DESC, payment_method, created_at_ts DESC)");

        db.execSQL(
            "CREATE TABLE IF NOT EXISTS suppliers (" +
                "shop_id TEXT NOT NULL, id TEXT NOT NULL, supplier_name TEXT, phone_number TEXT, is_active INTEGER DEFAULT 1, outstanding_balance REAL DEFAULT 0, " +
                "updated_at INTEGER NOT NULL, accessed_at INTEGER NOT NULL, payload_bytes INTEGER NOT NULL, payload TEXT NOT NULL, " +
                "PRIMARY KEY (shop_id, id)" +
            ")"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_suppliers_filter ON suppliers (shop_id, is_active, supplier_name)");

        db.execSQL(
            "CREATE TABLE IF NOT EXISTS purchases (" +
                "shop_id TEXT NOT NULL, id TEXT NOT NULL, supplier_id TEXT, payment_status TEXT, status TEXT, purchase_reference TEXT, purchase_date_ts INTEGER DEFAULT 0, date_key TEXT, " +
                "updated_at INTEGER NOT NULL, accessed_at INTEGER NOT NULL, payload_bytes INTEGER NOT NULL, payload TEXT NOT NULL, " +
                "PRIMARY KEY (shop_id, id)" +
            ")"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_purchases_filter ON purchases (shop_id, supplier_id, payment_status, purchase_date_ts DESC)");

        db.execSQL(
            "CREATE TABLE IF NOT EXISTS supplier_payments (" +
                "shop_id TEXT NOT NULL, id TEXT NOT NULL, supplier_id TEXT, purchase_id TEXT, payment_method TEXT, payment_date_ts INTEGER DEFAULT 0, date_key TEXT, " +
                "updated_at INTEGER NOT NULL, accessed_at INTEGER NOT NULL, payload_bytes INTEGER NOT NULL, payload TEXT NOT NULL, " +
                "PRIMARY KEY (shop_id, id)" +
            ")"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_supplier_payments_filter ON supplier_payments (shop_id, supplier_id, payment_method, payment_date_ts DESC)");

        db.execSQL(
            "CREATE TABLE IF NOT EXISTS voice_conversations (" +
                "shop_id TEXT NOT NULL, id TEXT NOT NULL, title TEXT, updated_at_ts INTEGER DEFAULT 0, " +
                "updated_at INTEGER NOT NULL, accessed_at INTEGER NOT NULL, payload_bytes INTEGER NOT NULL, payload TEXT NOT NULL, " +
                "PRIMARY KEY (shop_id, id)" +
            ")"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_voice_filter ON voice_conversations (shop_id, updated_at_ts DESC)");

        db.execSQL(
            "CREATE TABLE IF NOT EXISTS snapshots (" +
                "shop_id TEXT NOT NULL, key TEXT NOT NULL, kind TEXT NOT NULL, " +
                "updated_at INTEGER NOT NULL, accessed_at INTEGER NOT NULL, payload_bytes INTEGER NOT NULL, payload TEXT NOT NULL, " +
                "PRIMARY KEY (shop_id, key)" +
            ")"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_snapshots_lru ON snapshots (accessed_at ASC)");

        db.execSQL(
            "CREATE TABLE IF NOT EXISTS sync_state (" +
                "shop_id TEXT NOT NULL, section TEXT NOT NULL, hydrated INTEGER NOT NULL DEFAULT 0, synced_at INTEGER NOT NULL DEFAULT 0, meta TEXT, " +
                "PRIMARY KEY (shop_id, section)" +
            ")"
        );
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        for (String table : ENTITY_TABLES) {
            db.execSQL("DROP TABLE IF EXISTS " + table);
        }
        db.execSQL("DROP TABLE IF EXISTS snapshots");
        db.execSQL("DROP TABLE IF EXISTS sync_state");
        onCreate(db);
    }

    @JavascriptInterface
    public boolean isAvailable() {
        return true;
    }

    @JavascriptInterface
    public String queryRows(String table, String shopId, String filtersJson, String orderBy, int limit, int offset) {
        if (!ENTITY_TABLES.contains(table) || shopId == null || shopId.isEmpty()) {
            return "{\"items\":[],\"total\":0}";
        }
        synchronized (dbLock) {
            SQLiteDatabase db = getReadableDatabase();
            try {
                StringBuilder where = new StringBuilder("shop_id = ?");
                List<String> args = new ArrayList<>();
                args.add(shopId);

                if (filtersJson != null && !filtersJson.isEmpty()) {
                    JSONObject filters = new JSONObject(filtersJson);
                    String search = filters.optString("search", "").trim().toLowerCase(Locale.US);
                    if (!search.isEmpty()) {
                        appendSearchClause(table, search, where, args);
                    }
                    String dateFrom = filters.optString("dateFrom", "").trim();
                    if (!dateFrom.isEmpty() && FILTERABLE_COLUMNS.get(table).contains("date_key")) {
                        where.append(" AND date_key >= ?");
                        args.add(dateFrom);
                    }
                    String dateTo = filters.optString("dateTo", "").trim();
                    if (!dateTo.isEmpty() && FILTERABLE_COLUMNS.get(table).contains("date_key")) {
                        where.append(" AND date_key <= ?");
                        args.add(dateTo);
                    }
                    if (filters.optBoolean("hasBalance", false) && FILTERABLE_COLUMNS.get(table).contains("outstanding_balance")) {
                        where.append(" AND outstanding_balance > 0");
                    }
                    JSONObject exact = filters.optJSONObject("eq");
                    if (exact != null) {
                        Set<String> allowed = FILTERABLE_COLUMNS.get(table);
                        JSONArray names = exact.names();
                        if (names != null) {
                            for (int i = 0; i < names.length(); i++) {
                                String col = names.getString(i);
                                if (allowed.contains(col) && !exact.isNull(col)) {
                                    where.append(" AND ").append(col).append(" = ?");
                                    args.add(String.valueOf(exact.get(col)));
                                }
                            }
                        }
                    }
                }

                String[] argArr = args.toArray(new String[0]);
                int total = 0;
                try (Cursor countCursor = db.rawQuery("SELECT COUNT(*) FROM " + table + " WHERE " + where, argArr)) {
                    if (countCursor.moveToFirst()) {
                        total = countCursor.getInt(0);
                    }
                }

                String safeOrder = sanitizeOrderBy(table, orderBy);
                int safeLimit = limit > 0 ? Math.min(limit, 500) : 100;
                int safeOffset = Math.max(0, offset);

                StringBuilder json = new StringBuilder("{\"items\":[");
                String sql = "SELECT payload FROM " + table + " WHERE " + where +
                    (safeOrder.isEmpty() ? "" : " ORDER BY " + safeOrder) +
                    " LIMIT " + safeLimit + " OFFSET " + safeOffset;

                try (Cursor cursor = db.rawQuery(sql, argArr)) {
                    boolean first = true;
                    while (cursor.moveToNext()) {
                        String payload = cursor.getString(0);
                        if (payload == null || payload.isEmpty()) continue;
                        if (!first) json.append(',');
                        json.append(payload);
                        first = false;
                    }
                }
                json.append("],\"total\":").append(total).append('}');
                return json.toString();
            } catch (Exception e) {
                Log.e(TAG, "queryRows failed for " + table, e);
                return "{\"items\":[],\"total\":0}";
            }
        }
    }

    @JavascriptInterface
    public boolean upsertRows(String table, String shopId, String rowsJsonArray) {
        if (!ENTITY_TABLES.contains(table) || shopId == null || shopId.isEmpty()) return false;
        synchronized (dbLock) {
            SQLiteDatabase db = getWritableDatabase();
            try {
                JSONArray rows = new JSONArray(rowsJsonArray);
                long now = System.currentTimeMillis();
                db.beginTransaction();
                upsertRowsInternal(db, table, shopId, rows, now);
                enforceStorageCap(db);
                db.setTransactionSuccessful();
                return true;
            } catch (Exception e) {
                Log.e(TAG, "upsertRows failed for " + table, e);
                return false;
            } finally {
                if (db.inTransaction()) db.endTransaction();
            }
        }
    }

    @JavascriptInterface
    public boolean replaceSectionRows(String table, String shopId, String rowsJsonArray, String section, String metaJson) {
        if (!ENTITY_TABLES.contains(table) || shopId == null || shopId.isEmpty()) return false;
        synchronized (dbLock) {
            SQLiteDatabase db = getWritableDatabase();
            try {
                JSONArray rows = new JSONArray(rowsJsonArray);
                long now = System.currentTimeMillis();
                db.beginTransaction();
                db.delete(table, "shop_id = ?", new String[]{shopId});
                upsertRowsInternal(db, table, shopId, rows, now);
                if (section != null && !section.isEmpty()) {
                    setSyncStateInternal(db, shopId, section, true, now, metaJson);
                }
                enforceStorageCap(db);
                db.setTransactionSuccessful();
                return true;
            } catch (Exception e) {
                Log.e(TAG, "replaceSectionRows failed for " + table, e);
                return false;
            } finally {
                if (db.inTransaction()) db.endTransaction();
            }
        }
    }

    @JavascriptInterface
    public boolean deleteRows(String table, String shopId, String idsJsonArray) {
        if (!ENTITY_TABLES.contains(table) || shopId == null || shopId.isEmpty()) return false;
        synchronized (dbLock) {
            SQLiteDatabase db = getWritableDatabase();
            try {
                JSONArray ids = new JSONArray(idsJsonArray);
                if (ids.length() == 0) return true;
                db.beginTransaction();
                try (SQLiteStatement stmt = db.compileStatement("DELETE FROM " + table + " WHERE shop_id = ? AND id = ?")) {
                    for (int i = 0; i < ids.length(); i++) {
                        String id = ids.optString(i, "");
                        if (id.isEmpty()) continue;
                        stmt.bindString(1, shopId);
                        stmt.bindString(2, id);
                        stmt.executeUpdateDelete();
                    }
                }
                db.setTransactionSuccessful();
                return true;
            } catch (Exception e) {
                Log.e(TAG, "deleteRows failed for " + table, e);
                return false;
            } finally {
                if (db.inTransaction()) db.endTransaction();
            }
        }
    }

    @JavascriptInterface
    public String getSnapshot(String shopId, String key) {
        if (shopId == null || shopId.isEmpty() || key == null || key.isEmpty()) return "";
        synchronized (dbLock) {
            SQLiteDatabase db = getWritableDatabase();
            try (Cursor cursor = db.rawQuery(
                "SELECT payload FROM snapshots WHERE shop_id = ? AND key = ? LIMIT 1",
                new String[]{shopId, key}
            )) {
                if (cursor.moveToFirst()) {
                    String payload = cursor.getString(0);
                    db.execSQL(
                        "UPDATE snapshots SET accessed_at = ? WHERE shop_id = ? AND key = ?",
                        new Object[]{System.currentTimeMillis(), shopId, key}
                    );
                    return payload == null ? "" : payload;
                }
                return "";
            } catch (Exception e) {
                Log.e(TAG, "getSnapshot failed for " + key, e);
                return "";
            }
        }
    }

    @JavascriptInterface
    public boolean putSnapshot(String shopId, String key, String kind, String payloadJson) {
        if (shopId == null || shopId.isEmpty() || key == null || key.isEmpty() || payloadJson == null) return false;
        synchronized (dbLock) {
            SQLiteDatabase db = getWritableDatabase();
            try {
                long now = System.currentTimeMillis();
                long bytes = payloadJson.getBytes(StandardCharsets.UTF_8).length;
                if (bytes > MAX_STORAGE_BYTES) return false;
                db.beginTransaction();
                try (SQLiteStatement stmt = db.compileStatement(
                    "INSERT OR REPLACE INTO snapshots (shop_id, key, kind, updated_at, accessed_at, payload_bytes, payload) " +
                        "VALUES (?, ?, ?, ?, ?, ?, ?)"
                )) {
                    stmt.bindString(1, shopId);
                    stmt.bindString(2, key);
                    stmt.bindString(3, kind == null || kind.isEmpty() ? "detail" : kind);
                    stmt.bindLong(4, now);
                    stmt.bindLong(5, now);
                    stmt.bindLong(6, bytes);
                    stmt.bindString(7, payloadJson);
                    stmt.executeInsert();
                }
                enforceStorageCap(db);
                db.setTransactionSuccessful();
                return true;
            } catch (Exception e) {
                Log.e(TAG, "putSnapshot failed for " + key, e);
                return false;
            } finally {
                if (db.inTransaction()) db.endTransaction();
            }
        }
    }

    @JavascriptInterface
    public boolean deleteSnapshotsByPrefix(String shopId, String prefix) {
        if (shopId == null || shopId.isEmpty() || prefix == null) return false;
        synchronized (dbLock) {
            SQLiteDatabase db = getWritableDatabase();
            try {
                String escaped = prefix.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
                db.execSQL(
                    "DELETE FROM snapshots WHERE shop_id = ? AND key LIKE ? ESCAPE '\\'",
                    new Object[]{shopId, escaped + "%"}
                );
                return true;
            } catch (Exception e) {
                Log.e(TAG, "deleteSnapshotsByPrefix failed", e);
                return false;
            }
        }
    }

    @JavascriptInterface
    public String getSyncState(String shopId, String section) {
        if (shopId == null || shopId.isEmpty() || section == null || section.isEmpty()) return "";
        synchronized (dbLock) {
            SQLiteDatabase db = getReadableDatabase();
            try (Cursor cursor = db.rawQuery(
                "SELECT hydrated, synced_at, meta FROM sync_state WHERE shop_id = ? AND section = ? LIMIT 1",
                new String[]{shopId, section}
            )) {
                if (cursor.moveToFirst()) {
                    JSONObject obj = new JSONObject();
                    obj.put("hydrated", cursor.getInt(0) == 1);
                    obj.put("syncedAt", cursor.getLong(1));
                    String meta = cursor.getString(2);
                    obj.put("meta", meta != null && !meta.isEmpty() ? new JSONObject(meta) : new JSONObject());
                    return obj.toString();
                }
                return "";
            } catch (Exception e) {
                Log.e(TAG, "getSyncState failed", e);
                return "";
            }
        }
    }

    @JavascriptInterface
    public boolean setSyncState(String shopId, String section, boolean hydrated, String metaJson) {
        if (shopId == null || shopId.isEmpty() || section == null || section.isEmpty()) return false;
        synchronized (dbLock) {
            SQLiteDatabase db = getWritableDatabase();
            try {
                setSyncStateInternal(db, shopId, section, hydrated, System.currentTimeMillis(), metaJson);
                return true;
            } catch (Exception e) {
                Log.e(TAG, "setSyncState failed", e);
                return false;
            }
        }
    }

    @JavascriptInterface
    public boolean clearShop(String shopId) {
        if (shopId == null || shopId.isEmpty()) return false;
        synchronized (dbLock) {
            SQLiteDatabase db = getWritableDatabase();
            try {
                db.beginTransaction();
                for (String table : ENTITY_TABLES) {
                    db.delete(table, "shop_id = ?", new String[]{shopId});
                }
                db.delete("snapshots", "shop_id = ?", new String[]{shopId});
                db.delete("sync_state", "shop_id = ?", new String[]{shopId});
                db.setTransactionSuccessful();
                return true;
            } catch (Exception e) {
                Log.e(TAG, "clearShop failed", e);
                return false;
            } finally {
                if (db.inTransaction()) db.endTransaction();
            }
        }
    }

    @JavascriptInterface
    public String getStorageStats(String shopId) {
        synchronized (dbLock) {
            SQLiteDatabase db = getReadableDatabase();
            try {
                long payloadBytes = computeTotalPayloadBytes(db);
                File dbFile = appContext.getDatabasePath(DB_NAME);
                long fileBytes = dbFile != null && dbFile.exists() ? dbFile.length() : payloadBytes;
                JSONObject obj = new JSONObject();
                obj.put("payloadBytes", payloadBytes);
                obj.put("fileBytes", fileBytes);
                obj.put("maxBytes", MAX_STORAGE_BYTES);
                if (shopId != null && !shopId.isEmpty()) {
                    JSONObject counts = new JSONObject();
                    for (String table : ENTITY_TABLES) {
                        try (Cursor c = db.rawQuery("SELECT COUNT(*) FROM " + table + " WHERE shop_id = ?", new String[]{shopId})) {
                            counts.put(table, c.moveToFirst() ? c.getInt(0) : 0);
                        }
                    }
                    obj.put("rowCounts", counts);
                }
                return obj.toString();
            } catch (Exception e) {
                return "{\"payloadBytes\":0,\"fileBytes\":0,\"maxBytes\":" + MAX_STORAGE_BYTES + "}";
            }
        }
    }

    private void setSyncStateInternal(SQLiteDatabase db, String shopId, String section, boolean hydrated, long now, String metaJson) {
        try (SQLiteStatement stmt = db.compileStatement(
            "INSERT OR REPLACE INTO sync_state (shop_id, section, hydrated, synced_at, meta) VALUES (?, ?, ?, ?, ?)"
        )) {
            stmt.bindString(1, shopId);
            stmt.bindString(2, section);
            stmt.bindLong(3, hydrated ? 1 : 0);
            stmt.bindLong(4, now);
            stmt.bindString(5, metaJson == null ? "{}" : metaJson);
            stmt.executeInsert();
        }
    }

    private void upsertRowsInternal(SQLiteDatabase db, String table, String shopId, JSONArray rows, long now) throws Exception {
        if (rows.length() == 0) return;
        List<String> extraCols = TABLE_COLUMNS.get(table);
        StringBuilder sql = new StringBuilder("INSERT OR REPLACE INTO ").append(table).append(" (shop_id, id");
        for (String col : extraCols) {
            sql.append(", ").append(col);
        }
        sql.append(", updated_at, accessed_at, payload_bytes, payload) VALUES (?, ?");
        for (int i = 0; i < extraCols.size(); i++) {
            sql.append(", ?");
        }
        sql.append(", ?, ?, ?, ?)");

        try (SQLiteStatement stmt = db.compileStatement(sql.toString())) {
            for (int i = 0; i < rows.length(); i++) {
                JSONObject row = rows.optJSONObject(i);
                if (row == null) continue;
                String id = row.optString("id", "");
                String payloadJson = row.optString("payloadJson", "");
                if (id.isEmpty() || payloadJson.isEmpty()) continue;

                JSONObject cols = row.optJSONObject("cols");
                long bytes = payloadJson.getBytes(StandardCharsets.UTF_8).length;
                if (bytes > MAX_STORAGE_BYTES) continue;

                stmt.clearBindings();
                int idx = 1;
                stmt.bindString(idx++, shopId);
                stmt.bindString(idx++, id);
                for (String col : extraCols) {
                    bindColumnValue(stmt, idx++, col, cols);
                }
                stmt.bindLong(idx++, now);
                stmt.bindLong(idx++, now);
                stmt.bindLong(idx++, bytes);
                stmt.bindString(idx, payloadJson);
                stmt.executeInsert();
            }
        }
    }

    private void bindColumnValue(SQLiteStatement stmt, int index, String col, JSONObject cols) {
        if (cols == null || !cols.has(col) || cols.isNull(col)) {
            if (isNumericColumn(col)) {
                stmt.bindDouble(index, 0);
            } else {
                stmt.bindString(index, "");
            }
            return;
        }
        if (isIntegerColumn(col)) {
            Object val = cols.opt(col);
            if (val instanceof Boolean) {
                stmt.bindLong(index, ((Boolean) val) ? 1L : 0L);
            } else {
                stmt.bindLong(index, cols.optLong(col, 0L));
            }
        } else if (isRealColumn(col)) {
            stmt.bindDouble(index, cols.optDouble(col, 0.0));
        } else {
            stmt.bindString(index, cols.optString(col, ""));
        }
    }

    private boolean isIntegerColumn(String col) {
        return "is_active".equals(col) || "product_count".equals(col) || col.endsWith("_ts");
    }

    private boolean isRealColumn(String col) {
        return "quantity".equals(col) || "selling_price".equals(col) || "purchase_price".equals(col) ||
            "minimum_stock".equals(col) || "outstanding_balance".equals(col) || "balance_due".equals(col);
    }

    private boolean isNumericColumn(String col) {
        return isIntegerColumn(col) || isRealColumn(col);
    }

    private void appendSearchClause(String table, String search, StringBuilder where, List<String> args) {
        String pattern = "%" + escapeLike(search) + "%";
        switch (table) {
            case "products":
                where.append(" AND (LOWER(name) LIKE ? ESCAPE '\\' OR LOWER(sku) LIKE ? ESCAPE '\\' OR LOWER(barcode) LIKE ? ESCAPE '\\')");
                args.add(pattern);
                args.add(pattern);
                args.add(pattern);
                break;
            case "categories":
                where.append(" AND LOWER(name) LIKE ? ESCAPE '\\'");
                args.add(pattern);
                break;
            case "customers":
                where.append(" AND (LOWER(name) LIKE ? ESCAPE '\\' OR LOWER(phone) LIKE ? ESCAPE '\\')");
                args.add(pattern);
                args.add(pattern);
                break;
            case "sales":
                where.append(" AND (LOWER(sale_number) LIKE ? ESCAPE '\\' OR LOWER(customer_name) LIKE ? ESCAPE '\\' OR LOWER(payload) LIKE ? ESCAPE '\\')");
                args.add(pattern);
                args.add(pattern);
                args.add(pattern);
                break;
            case "suppliers":
                where.append(" AND (LOWER(supplier_name) LIKE ? ESCAPE '\\' OR LOWER(phone_number) LIKE ? ESCAPE '\\' OR LOWER(payload) LIKE ? ESCAPE '\\')");
                args.add(pattern);
                args.add(pattern);
                args.add(pattern);
                break;
            case "purchases":
                where.append(" AND (LOWER(purchase_reference) LIKE ? ESCAPE '\\' OR LOWER(payload) LIKE ? ESCAPE '\\')");
                args.add(pattern);
                args.add(pattern);
                break;
            default:
                where.append(" AND LOWER(payload) LIKE ? ESCAPE '\\'");
                args.add(pattern);
                break;
        }
    }

    private String escapeLike(String input) {
        return input.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    private String sanitizeOrderBy(String table, String orderBy) {
        if (orderBy == null || orderBy.trim().isEmpty()) {
            switch (table) {
                case "products":
                case "categories":
                    return "LOWER(name) ASC";
                case "customers":
                    return "outstanding_balance DESC, LOWER(name) ASC";
                case "sales":
                case "stock_movements":
                    return "created_at_ts DESC";
                case "suppliers":
                    return "LOWER(supplier_name) ASC";
                case "purchases":
                    return "purchase_date_ts DESC";
                case "supplier_payments":
                    return "payment_date_ts DESC";
                case "voice_conversations":
                    return "updated_at_ts DESC";
                case "stock_alerts":
                    return "quantity ASC";
                default:
                    return "";
            }
        }
        String normalized = orderBy.trim();
        if ("name_asc".equals(normalized) && FILTERABLE_COLUMNS.get(table).contains("name")) return "LOWER(name) ASC";
        if ("name_desc".equals(normalized) && FILTERABLE_COLUMNS.get(table).contains("name")) return "LOWER(name) DESC";
        if ("updated_desc".equals(normalized)) return "updated_at DESC";
        if ("created_desc".equals(normalized) && FILTERABLE_COLUMNS.get(table).contains("created_at_ts")) return "created_at_ts DESC";
        if ("quantity_asc".equals(normalized) && FILTERABLE_COLUMNS.get(table).contains("quantity")) return "quantity ASC";
        return "";
    }

    private long computeTotalPayloadBytes(SQLiteDatabase db) {
        long total = 0;
        for (String table : EVICTION_TABLES) {
            try (Cursor c = db.rawQuery("SELECT COALESCE(SUM(payload_bytes), 0) FROM " + table, null)) {
                if (c.moveToFirst()) {
                    total += c.getLong(0);
                }
            }
        }
        return total;
    }

    private void enforceStorageCap(SQLiteDatabase db) {
        long total = computeTotalPayloadBytes(db);
        if (total <= MAX_STORAGE_BYTES) return;

        for (String table : EVICTION_TABLES) {
            if (total <= TARGET_AFTER_EVICTION_BYTES) break;
            String keyCol = "snapshots".equals(table) ? "key" : "id";
            String extraFilter = "snapshots".equals(table) ? "WHERE kind != 'core_summary'" : "";
            List<String[]> toDelete = new ArrayList<>();
            long reclaimed = 0;

            try (Cursor c = db.rawQuery(
                "SELECT shop_id, " + keyCol + ", payload_bytes FROM " + table + " " + extraFilter + " ORDER BY accessed_at ASC LIMIT 250",
                null
            )) {
                while (c.moveToNext() && (total - reclaimed) > TARGET_AFTER_EVICTION_BYTES) {
                    toDelete.add(new String[]{c.getString(0), c.getString(1)});
                    reclaimed += c.getLong(2);
                }
            }

            if (!toDelete.isEmpty()) {
                try (SQLiteStatement del = db.compileStatement(
                    "DELETE FROM " + table + " WHERE shop_id = ? AND " + keyCol + " = ?"
                )) {
                    for (String[] pair : toDelete) {
                        del.bindString(1, pair[0]);
                        del.bindString(2, pair[1]);
                        del.executeUpdateDelete();
                    }
                }
                total -= reclaimed;
            }
        }
    }
}
