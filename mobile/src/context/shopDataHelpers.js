import {
  computeStockStatus,
  dedupeById,
  getId,
  normalizeStockStatus,
} from "../storage/shopSqlRepository";

export class BoundedLruCache {
  constructor(maxEntries = 12) {
    this.maxEntries = maxEntries;
    this.map = new Map();
  }

  get(key) {
    if (!this.map.has(key)) return undefined;
    const val = this.map.get(key);
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  set(key, value) {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) this.map.delete(oldestKey);
    }
    this.map.set(key, value);
  }

  delete(key) {
    this.map.delete(key);
  }

  deleteByPrefix(prefix) {
    for (const key of Array.from(this.map.keys())) {
      if (String(key).startsWith(prefix)) this.map.delete(key);
    }
  }

  clear() {
    this.map.clear();
  }
}

export const dateKey = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;

export const todayKey = () => dateKey(new Date());

export const monthStartKey = () => {
  const now = new Date();
  return dateKey(new Date(now.getFullYear(), now.getMonth(), 1));
};

export const normalizeProduct = (product) => {
  if (!product) return null;
  const id = getId(product);
  const stockStatus = normalizeStockStatus(
    product.stockStatus ||
      computeStockStatus(product.quantity, product.minimumStock),
  );
  return { ...product, id, stockStatus };
};

export const patchSummaryMetrics = (summary, patch) => {
  if (!summary) return summary;
  const next = { ...summary, ...patch };
  if ("totalActiveProducts" in next) next.totalProducts = next.totalActiveProducts;
  if ("totalActiveCategories" in next)
    next.totalCategories = next.totalActiveCategories;
  if ("totalStockValuation" in next)
    next.totalStockValue = next.totalStockValuation;
  if ("lowStockProductCount" in next)
    next.lowStockProducts = next.lowStockProductCount;
  if ("outOfStockProductCount" in next)
    next.outOfStockProducts = next.outOfStockProductCount;
  return next;
};

export const applyProductQuantityPatch = (product, newQuantity, extra = {}) => {
  const qty = Math.max(0, Number(newQuantity || 0));
  const min = Number(product.minimumStock || 0);
  const stockStatus = computeStockStatus(qty, min);
  return {
    ...product,
    ...extra,
    quantity: qty,
    stockStatus,
  };
};

export const patchAlertsArray = (alerts = [], updatedProduct) => {
  if (!updatedProduct) return alerts;
  const id = getId(updatedProduct);
  const filtered = (alerts || []).filter((item) => getId(item) !== id);
  if (
    updatedProduct.stockStatus === "lowStock" ||
    updatedProduct.stockStatus === "outOfStock"
  ) {
    return dedupeById([updatedProduct, ...filtered]).sort(
      (a, b) => Number(a.quantity || 0) - Number(b.quantity || 0),
    );
  }
  return filtered;
};

export const patchHomeDataForSale = (homeData, sale, updatedProducts = []) => {
  if (!homeData) return homeData;
  const nextRecent = sale
    ? dedupeById([sale, ...(homeData.recent || [])]).slice(0, 5)
    : homeData.recent || [];
  let nextAlerts = homeData.alerts || [];
  for (const prod of updatedProducts) {
    nextAlerts = patchAlertsArray(nextAlerts, prod);
  }
  const currentSales = homeData.sales || {};
  const addedTotal = Number(sale?.total || 0);
  const nextSales = sale
    ? {
        ...currentSales,
        salesTotal: Number(currentSales.salesTotal || 0) + addedTotal,
        billCount: Number(currentSales.billCount || 0) + 1,
      }
    : currentSales;

  return {
    ...homeData,
    recent: nextRecent,
    alerts: nextAlerts.slice(0, 6),
    sales: nextSales,
  };
};

export const patchHomeDataForInventory = (homeData, summary, updatedProduct) => {
  if (!homeData) return homeData;
  let nextAlerts = homeData.alerts || [];
  if (updatedProduct) {
    nextAlerts = patchAlertsArray(nextAlerts, updatedProduct).slice(0, 6);
  }
  return {
    ...homeData,
    inventory: summary || homeData.inventory,
    alerts: nextAlerts,
  };
};

export const detectMutatingVoiceTools = (toolResults = []) => {
  const sections = new Set();
  for (const entry of toolResults || []) {
    const name = String(entry?.tool || entry?.name || "").toLowerCase();
    if (!name) continue;
    if (name.includes("product") || name.includes("stock")) {
      sections.add("products");
      sections.add("inventorySummary");
      sections.add("alerts");
      sections.add("stockMovements");
      sections.add("home");
    }
    if (name.includes("customer")) {
      sections.add("customers");
    }
    if (name.includes("sale") || name.includes("bill")) {
      sections.add("sales");
      sections.add("home");
      sections.add("reports");
    }
  }
  return Array.from(sections);
};
