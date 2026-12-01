import localSqlDb from "./localSqlDb";

export const normalizeStockStatus = (status) =>
  ({
    IN_STOCK: "inStock",
    LOW_STOCK: "lowStock",
    OUT_OF_STOCK: "outOfStock",
  })[status] || status || "inStock";

export const computeStockStatus = (quantity, minimumStock) => {
  const qty = Number(quantity || 0);
  const min = Number(minimumStock || 0);
  if (qty <= 0) return "outOfStock";
  if (qty <= min) return "lowStock";
  return "inStock";
};

export const getId = (item) =>
  String(item?.id || item?._id || "");

export const dedupeById = (items = [], prepend = false) => {
  const map = new Map();
  if (prepend) {
    for (const item of items) {
      const id = getId(item);
      if (!id) continue;
      map.set(id, { ...item, id });
    }
  } else {
    for (const item of items) {
      const id = getId(item);
      if (!id) continue;
      const existing = map.get(id);
      map.set(id, existing ? { ...existing, ...item, id } : { ...item, id });
    }
  }
  return Array.from(map.values());
};

const toTs = (value) => {
  if (!value) return 0;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
};

export const toLocalDateKey = (value) => {
  if (!value) return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
};

const toProductRow = (item) => {
  const id = getId(item);
  if (!id) return null;
  const stockStatus = normalizeStockStatus(
    item.stockStatus || computeStockStatus(item.quantity, item.minimumStock),
  );
  const payload = { ...item, id, stockStatus };
  return {
    id,
    cols: {
      category_id: String(item.categoryId || ""),
      stock_status: stockStatus,
      name: String(item.name || ""),
      sku: String(item.sku || ""),
      barcode: String(item.barcode || ""),
      is_active: item.isArchived || item.isActive === false ? 0 : 1,
      quantity: Number(item.quantity || 0),
      selling_price: Number(item.sellingPrice || 0),
      purchase_price: Number(item.purchasePrice || 0),
      minimum_stock: Number(item.minimumStock || 0),
    },
    payload,
  };
};

const toCategoryRow = (item) => {
  const id = getId(item);
  if (!id) return null;
  const payload = { ...item, id };
  return {
    id,
    cols: {
      name: String(item.name || ""),
      is_active: item.isActive === false ? 0 : 1,
      product_count: Number(item.productCount || 0),
    },
    payload,
  };
};

const toMovementRow = (item) => {
  const id = getId(item);
  if (!id) return null;
  const payload = { ...item, id };
  return {
    id,
    cols: {
      product_id: String(item.productId || ""),
      created_at_ts: toTs(item.createdAt),
    },
    payload,
  };
};

const toAlertRow = (item) => {
  const id = getId(item);
  if (!id) return null;
  const stockStatus = normalizeStockStatus(
    item.stockStatus || computeStockStatus(item.quantity, item.minimumStock),
  );
  const payload = { ...item, id, stockStatus };
  return {
    id,
    cols: {
      stock_status: stockStatus,
      quantity: Number(item.quantity || 0),
    },
    payload,
  };
};

const toCustomerRow = (item) => {
  const id = getId(item);
  if (!id) return null;
  const payload = { ...item, id };
  return {
    id,
    cols: {
      name: String(item.name || ""),
      phone: String(item.phone || ""),
      outstanding_balance: Number(item.outstandingBalance || 0),
    },
    payload,
  };
};

const toSaleRow = (item) => {
  const id = getId(item);
  if (!id) return null;
  const customerId = String(item.customerId || item.customer?.id || "");
  const customerName = String(item.customerName || item.customer?.name || "");
  const payload = {
    ...item,
    id,
    customerId: customerId || undefined,
    customerName: customerName || item.customerName || "",
  };
  return {
    id,
    cols: {
      sale_number: String(item.saleNumber || ""),
      customer_id: customerId,
      customer_name: customerName,
      payment_method: String(item.paymentMethod || ""),
      balance_due: Number(item.balanceDue || 0),
      created_at_ts: toTs(item.createdAt),
      date_key: toLocalDateKey(item.createdAt),
    },
    payload,
  };
};

const toSupplierRow = (item) => {
  const id = getId(item);
  if (!id) return null;
  const payload = { ...item, id };
  return {
    id,
    cols: {
      supplier_name: String(item.supplierName || ""),
      phone_number: String(item.phoneNumber || ""),
      is_active: item.isActive === false ? 0 : 1,
      outstanding_balance: Number(item.outstandingBalance || 0),
    },
    payload,
  };
};

const toPurchaseRow = (item) => {
  const id = getId(item);
  if (!id) return null;
  const supplierId = String(item.supplierId || item.supplier?.id || "");
  const payload = { ...item, id, supplierId };
  return {
    id,
    cols: {
      supplier_id: supplierId,
      payment_status: String(item.paymentStatus || ""),
      status: String(item.status || "POSTED"),
      purchase_reference: String(item.purchaseReference || ""),
      purchase_date_ts: toTs(item.purchaseDate),
      date_key: toLocalDateKey(item.purchaseDate),
    },
    payload,
  };
};

const toSupplierPaymentRow = (item) => {
  const id = getId(item);
  if (!id) return null;
  const supplierId = String(item.supplierId || "");
  const purchaseId = String(item.purchaseId || "");
  const payload = { ...item, id, supplierId, purchaseId };
  return {
    id,
    cols: {
      supplier_id: supplierId,
      purchase_id: purchaseId,
      payment_method: String(item.paymentMethod || ""),
      payment_date_ts: toTs(item.paymentDate),
      date_key: toLocalDateKey(item.paymentDate),
    },
    payload,
  };
};

const toVoiceRow = (item) => {
  const id = getId(item);
  if (!id) return null;
  const payload = { ...item, id };
  return {
    id,
    cols: {
      title: String(item.title || ""),
      updated_at_ts: toTs(item.updatedAt),
    },
    payload,
  };
};

const mapRows = (items, mapper) => (items || []).map(mapper).filter(Boolean);

export const shopSqlRepository = {
  // Products
  queryProducts: (shopId, { search, status, categoryId, limit = 20, offset = 0 } = {}) =>
    localSqlDb.queryRows("products", shopId, {
      filters: {
        search: search || "",
        eq: {
          is_active: 1,
          ...(status && status !== "all" ? { stock_status: status } : {}),
          ...(categoryId ? { category_id: categoryId } : {}),
        },
      },
      orderBy: "name_asc",
      limit,
      offset,
    }),
  replaceProducts: (shopId, items, meta) =>
    localSqlDb.replaceSectionRows(
      "products",
      shopId,
      mapRows(items, toProductRow),
      "products",
      meta,
    ),
  upsertProducts: (shopId, items) =>
    localSqlDb.upsertRows("products", shopId, mapRows(items, toProductRow)),
  deleteProducts: (shopId, ids) => localSqlDb.deleteRows("products", shopId, ids),

  // Categories
  queryCategories: (shopId, { search, includeInactive = false, limit = 100 } = {}) =>
    localSqlDb.queryRows("categories", shopId, {
      filters: {
        search: search || "",
        eq: includeInactive ? {} : { is_active: 1 },
      },
      orderBy: "name_asc",
      limit,
      offset: 0,
    }),
  replaceCategories: (shopId, items, meta) =>
    localSqlDb.replaceSectionRows(
      "categories",
      shopId,
      mapRows(items, toCategoryRow),
      "categories",
      meta,
    ),
  upsertCategories: (shopId, items) =>
    localSqlDb.upsertRows("categories", shopId, mapRows(items, toCategoryRow)),
  deleteCategories: (shopId, ids) =>
    localSqlDb.deleteRows("categories", shopId, ids),

  // Stock Movements
  queryStockMovements: (shopId, { productId, limit = 100, offset = 0 } = {}) =>
    localSqlDb.queryRows("stock_movements", shopId, {
      filters: {
        eq: productId ? { product_id: productId } : {},
      },
      orderBy: "created_desc",
      limit,
      offset,
    }),
  replaceStockMovements: (shopId, items, meta) =>
    localSqlDb.replaceSectionRows(
      "stock_movements",
      shopId,
      mapRows(items, toMovementRow),
      "stock_movements",
      meta,
    ),
  upsertStockMovements: (shopId, items) =>
    localSqlDb.upsertRows(
      "stock_movements",
      shopId,
      mapRows(items, toMovementRow),
    ),

  // Stock Alerts
  queryAlerts: (shopId, { limit = 100, offset = 0 } = {}) =>
    localSqlDb.queryRows("stock_alerts", shopId, {
      filters: {},
      orderBy: "quantity_asc",
      limit,
      offset,
    }),
  replaceAlerts: (shopId, items, meta) =>
    localSqlDb.replaceSectionRows(
      "stock_alerts",
      shopId,
      mapRows(items, toAlertRow),
      "stock_alerts",
      meta,
    ),
  upsertAlerts: (shopId, items) =>
    localSqlDb.upsertRows("stock_alerts", shopId, mapRows(items, toAlertRow)),
  deleteAlerts: (shopId, ids) =>
    localSqlDb.deleteRows("stock_alerts", shopId, ids),

  // Customers
  queryCustomers: (shopId, { search, filter = "all", limit = 25, offset = 0 } = {}) =>
    localSqlDb.queryRows("customers", shopId, {
      filters: {
        search: search || "",
        hasBalance: filter === "withBalance",
      },
      limit,
      offset,
    }),
  replaceCustomers: (shopId, items, meta) =>
    localSqlDb.replaceSectionRows(
      "customers",
      shopId,
      mapRows(items, toCustomerRow),
      "customers",
      meta,
    ),
  upsertCustomers: (shopId, items) =>
    localSqlDb.upsertRows("customers", shopId, mapRows(items, toCustomerRow)),

  // Sales
  querySales: (
    shopId,
    { search, paymentMethod, from, to, limit = 20, offset = 0 } = {},
  ) =>
    localSqlDb.queryRows("sales", shopId, {
      filters: {
        search: search || "",
        dateFrom: from || "",
        dateTo: to || "",
        eq: paymentMethod ? { payment_method: paymentMethod } : {},
      },
      orderBy: "created_desc",
      limit,
      offset,
    }),
  replaceSales: (shopId, items, meta) =>
    localSqlDb.replaceSectionRows(
      "sales",
      shopId,
      mapRows(items, toSaleRow),
      "sales",
      meta,
    ),
  upsertSales: (shopId, items) =>
    localSqlDb.upsertRows("sales", shopId, mapRows(items, toSaleRow)),

  // Suppliers
  querySuppliers: (shopId, { search, isActive = "true", limit = 20, offset = 0 } = {}) =>
    localSqlDb.queryRows("suppliers", shopId, {
      filters: {
        search: search || "",
        eq:
          isActive === "all" || isActive === undefined
            ? {}
            : { is_active: isActive === "true" || isActive === true ? 1 : 0 },
      },
      limit,
      offset,
    }),
  replaceSuppliers: (shopId, items, meta) =>
    localSqlDb.replaceSectionRows(
      "suppliers",
      shopId,
      mapRows(items, toSupplierRow),
      "suppliers",
      meta,
    ),
  upsertSuppliers: (shopId, items) =>
    localSqlDb.upsertRows("suppliers", shopId, mapRows(items, toSupplierRow)),

  // Purchases
  queryPurchases: (
    shopId,
    { search, paymentStatus, supplierId, from, to, limit = 20, offset = 0 } = {},
  ) =>
    localSqlDb.queryRows("purchases", shopId, {
      filters: {
        search: search || "",
        dateFrom: from || "",
        dateTo: to || "",
        eq: {
          ...(paymentStatus ? { payment_status: paymentStatus } : {}),
          ...(supplierId ? { supplier_id: supplierId } : {}),
        },
      },
      limit,
      offset,
    }),
  replacePurchases: (shopId, items, meta) =>
    localSqlDb.replaceSectionRows(
      "purchases",
      shopId,
      mapRows(items, toPurchaseRow),
      "purchases",
      meta,
    ),
  upsertPurchases: (shopId, items) =>
    localSqlDb.upsertRows("purchases", shopId, mapRows(items, toPurchaseRow)),

  // Supplier Payments
  querySupplierPayments: (
    shopId,
    { paymentMethod, supplierId, from, to, limit = 20, offset = 0 } = {},
  ) =>
    localSqlDb.queryRows("supplier_payments", shopId, {
      filters: {
        dateFrom: from || "",
        dateTo: to || "",
        eq: {
          ...(paymentMethod ? { payment_method: paymentMethod } : {}),
          ...(supplierId ? { supplier_id: supplierId } : {}),
        },
      },
      limit,
      offset,
    }),
  replaceSupplierPayments: (shopId, items, meta) =>
    localSqlDb.replaceSectionRows(
      "supplier_payments",
      shopId,
      mapRows(items, toSupplierPaymentRow),
      "supplier_payments",
      meta,
    ),
  upsertSupplierPayments: (shopId, items) =>
    localSqlDb.upsertRows(
      "supplier_payments",
      shopId,
      mapRows(items, toSupplierPaymentRow),
    ),

  // Voice Conversations
  queryVoiceConversations: (shopId, { limit = 50 } = {}) =>
    localSqlDb.queryRows("voice_conversations", shopId, {
      filters: {},
      limit,
      offset: 0,
    }),
  replaceVoiceConversations: (shopId, items, meta) =>
    localSqlDb.replaceSectionRows(
      "voice_conversations",
      shopId,
      mapRows(items, toVoiceRow),
      "voice_conversations",
      meta,
    ),
  upsertVoiceConversations: (shopId, items) =>
    localSqlDb.upsertRows(
      "voice_conversations",
      shopId,
      mapRows(items, toVoiceRow),
    ),
  deleteVoiceConversations: (shopId, ids) =>
    localSqlDb.deleteRows("voice_conversations", shopId, ids),

  // Snapshots & Sync State
  getSnapshot: (shopId, key) => localSqlDb.getSnapshot(shopId, key),
  putSnapshot: (shopId, key, kind, value) =>
    localSqlDb.putSnapshot(shopId, key, kind, value),
  deleteSnapshotsByPrefix: (shopId, prefix) =>
    localSqlDb.deleteSnapshotsByPrefix(shopId, prefix),
  getSyncState: (shopId, section) => localSqlDb.getSyncState(shopId, section),
  setSyncState: (shopId, section, hydrated, meta) =>
    localSqlDb.setSyncState(shopId, section, hydrated, meta),
  clearShop: (shopId) => localSqlDb.clearShop(shopId),
  getStorageStats: (shopId) => localSqlDb.getStorageStats(shopId),
};

export default shopSqlRepository;
