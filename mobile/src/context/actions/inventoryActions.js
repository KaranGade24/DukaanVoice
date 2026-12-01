import * as inventoryService from "../../services/inventoryService";
import * as saleService from "../../services/saleService";
import shopSqlRepository, {
  dedupeById,
  getId,
} from "../../storage/shopSqlRepository";
import {
  applyProductQuantityPatch,
  normalizeProduct,
  patchAlertsArray,
  patchHomeDataForInventory,
  patchSummaryMetrics,
  todayKey,
} from "../shopDataHelpers";

export function createInventoryActions(store) {
  const requireSession = () => {
    const { token, shopId } = store.getSession();
    return { token, shopId };
  };

  const syncAlertsForProduct = async (shopId, product) => {
    if (!shopId || !product) return;
    const id = getId(product);
    if (
      product.stockStatus === "lowStock" ||
      product.stockStatus === "outOfStock"
    ) {
      await shopSqlRepository.upsertAlerts(shopId, [product]);
    } else {
      await shopSqlRepository.deleteAlerts(shopId, [id]);
    }
    if (store.hydratedSections.has("alerts")) {
      store.setSlice("alerts", (prev) => ({
        ...prev,
        items: patchAlertsArray(prev.items, product),
      }));
    }
  };

  const loadHome = async ({ forceRefresh = false } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return null;

    if (!forceRefresh && store.hydratedSections.has("home")) {
      const current = store.getSlice("home").data;
      if (current) return current;
    }

    const cachedSnapshot = await shopSqlRepository.getSnapshot(
      shopId,
      "home:overview",
    );
    if (cachedSnapshot && !store.getSlice("home").data) {
      store.setSlice("home", { data: cachedSnapshot, loading: true, error: null });
    } else if (!store.getSlice("home").data) {
      store.setSlice("home", { loading: true, error: null });
    }

    return store.runOnce(`home:${shopId}:${forceRefresh}`, async () => {
      try {
        const day = todayKey();
        const [inventory, alerts, sales, recent] = await Promise.all([
          inventoryService.getSummary(token),
          inventoryService.getAlerts(token, { page: 1, limit: 6 }),
          saleService.getSalesSummary(token, { from: day, to: day }),
          saleService.getSales(token, { from: day, to: day, page: 1, limit: 5 }),
        ]);
        const nextData = {
          inventory,
          alerts: dedupeById(alerts?.items || []),
          sales,
          recent: dedupeById(recent?.items || []),
        };
        await Promise.all([
          shopSqlRepository.putSnapshot(shopId, "home:overview", "core_summary", nextData),
          shopSqlRepository.putSnapshot(shopId, "inventory:summary", "core_summary", inventory),
          nextData.alerts.length
            ? shopSqlRepository.upsertAlerts(shopId, nextData.alerts)
            : Promise.resolve(),
          nextData.recent.length
            ? shopSqlRepository.upsertSales(shopId, nextData.recent)
            : Promise.resolve(),
        ]);
        store.hydratedSections.add("home");
        store.setSlice("home", { data: nextData, loading: false, error: null });
        return nextData;
      } catch (err) {
        if (cachedSnapshot) {
          store.setSlice("home", {
            data: cachedSnapshot,
            loading: false,
            error: null,
          });
          return cachedSnapshot;
        }
        store.setSlice("home", {
          loading: false,
          error: err?.message || "Failed to load",
        });
        throw err;
      }
    });
  };

  const ensureCategoriesHydrated = async ({ forceRefresh = false } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return [];

    if (!forceRefresh && store.hydratedSections.has("categories")) {
      const res = await shopSqlRepository.queryCategories(shopId, {
        includeInactive: true,
        limit: 200,
      });
      return res.items || [];
    }

    return store.runOnce(`categories:${shopId}:${forceRefresh}`, async () => {
      const cached = await shopSqlRepository.queryCategories(shopId, {
        includeInactive: true,
        limit: 200,
      });
      try {
        const groups = await inventoryService.getCategories(token, {
          includeInactive: true,
          limit: 100,
        });
        const deduped = dedupeById(groups || []);
        await shopSqlRepository.replaceCategories(shopId, deduped, {
          count: deduped.length,
        });
        store.hydratedSections.add("categories");
        return deduped;
      } catch (err) {
        if (cached.items.length) return cached.items;
        throw err;
      }
    });
  };

  const ensureProductsHydrated = async ({ forceRefresh = false } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return { summary: null, meta: { page: 1, pages: 1, total: 0 } };

    if (!forceRefresh && store.hydratedSections.has("products")) {
      const [summary, syncState] = await Promise.all([
        shopSqlRepository.getSnapshot(shopId, "inventory:summary"),
        shopSqlRepository.getSyncState(shopId, "products"),
      ]);
      return {
        summary,
        meta: syncState?.meta || { serverPage: 1, serverPages: 1, serverTotal: 0 },
      };
    }

    return store.runOnce(`products:${shopId}:${forceRefresh}`, async () => {
      try {
        const [overview, list] = await Promise.all([
          inventoryService.getSummary(token),
          inventoryService.getProducts(token, {
            page: 1,
            limit: 100,
            sortBy: "name",
            sortOrder: "asc",
          }),
        ]);
        const items = dedupeById((list.items || []).map(normalizeProduct));
        const meta = {
          serverPage: Number(list.page || 1),
          serverPages: Number(list.pages || 1),
          serverTotal: Number(list.total || items.length),
        };
        await Promise.all([
          shopSqlRepository.replaceProducts(shopId, items, meta),
          shopSqlRepository.putSnapshot(shopId, "inventory:summary", "core_summary", overview),
        ]);
        store.hydratedSections.add("products");
        return { summary: overview, meta };
      } catch (err) {
        const [summary, cached] = await Promise.all([
          shopSqlRepository.getSnapshot(shopId, "inventory:summary"),
          shopSqlRepository.queryProducts(shopId, { limit: 1 }),
        ]);
        if (summary && cached.total > 0) {
          return {
            summary,
            meta: { serverPage: 1, serverPages: 1, serverTotal: cached.total },
          };
        }
        throw err;
      }
    });
  };

  const queryInventoryProducts = async ({
    search = "",
    status = "all",
    categoryId = "",
    page = 1,
    limit = 20,
    forceRefresh = false,
  } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return null;

    if (!store.getSlice("inventory").summary) {
      store.setSlice("inventory", { loading: true, error: "" });
    }

    try {
      const [{ summary, meta }, allCats] = await Promise.all([
        ensureProductsHydrated({ forceRefresh }),
        ensureCategoriesHydrated({ forceRefresh }),
      ]);
      const activeCats = (allCats || []).filter((c) => c.isActive !== false);
      const local = await shopSqlRepository.queryProducts(shopId, {
        search,
        status,
        categoryId,
        limit: page * limit,
        offset: 0,
      });

      const localPages = Math.max(1, Math.ceil((local.total || 0) / limit));
      const hasMoreOnServer = (meta.serverPage || 1) < (meta.serverPages || 1);
      const effectivePages = hasMoreOnServer
        ? Math.max(localPages + 1, meta.serverPages || 1)
        : localPages;

      store.setSlice("inventory", {
        summary,
        categories: activeCats,
        products: local.items || [],
        total: local.total || 0,
        page,
        pages: effectivePages,
        loading: false,
        error: "",
      });
      return {
        summary,
        categories: activeCats,
        products: local.items || [],
        page,
        pages: effectivePages,
      };
    } catch (err) {
      store.setSlice("inventory", {
        loading: false,
        error: err?.message || "Unable to load inventory",
      });
      throw err;
    }
  };

  const loadMoreInventoryProducts = async ({
    search = "",
    status = "all",
    categoryId = "",
    currentPage = 1,
    limit = 20,
  } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return null;

    const syncState = await shopSqlRepository.getSyncState(shopId, "products");
    const meta = syncState?.meta || { serverPage: 1, serverPages: 1 };
    const nextPage = currentPage + 1;

    const localAfter = await shopSqlRepository.queryProducts(shopId, {
      search,
      status,
      categoryId,
      limit: nextPage * limit,
      offset: 0,
    });

    if (localAfter.items.length > currentPage * limit || meta.serverPage >= meta.serverPages) {
      const localPages = Math.max(1, Math.ceil((localAfter.total || 0) / limit));
      const pages =
        meta.serverPage < meta.serverPages
          ? Math.max(localPages + 1, meta.serverPages)
          : localPages;
      store.setSlice("inventory", {
        products: localAfter.items,
        page: nextPage,
        pages,
      });
      return { items: localAfter.items, page: nextPage, pages };
    }

    const nextServerPage = (meta.serverPage || 1) + 1;
    const list = await inventoryService.getProducts(token, {
      page: nextServerPage,
      limit: 100,
      sortBy: "name",
      sortOrder: "asc",
    });
    const newItems = dedupeById((list.items || []).map(normalizeProduct));
    await shopSqlRepository.upsertProducts(shopId, newItems);
    const updatedMeta = {
      serverPage: Number(list.page || nextServerPage),
      serverPages: Number(list.pages || meta.serverPages),
      serverTotal: Number(list.total || meta.serverTotal || 0),
    };
    await shopSqlRepository.setSyncState(shopId, "products", true, updatedMeta);

    return queryInventoryProducts({
      search,
      status,
      categoryId,
      page: nextPage,
      limit,
    });
  };

  const loadCategories = async ({
    search = "",
    includeInactive = true,
    forceRefresh = false,
  } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return [];

    if (!store.getSlice("categories").items.length) {
      store.setSlice("categories", { loading: true, error: "" });
    }
    try {
      await ensureCategoriesHydrated({ forceRefresh });
      const res = await shopSqlRepository.queryCategories(shopId, {
        search,
        includeInactive,
        limit: 200,
      });
      store.setSlice("categories", {
        items: res.items || [],
        loading: false,
        error: "",
      });
      return res.items || [];
    } catch (err) {
      store.setSlice("categories", {
        loading: false,
        error: err?.message || "Unable to load categories",
      });
      throw err;
    }
  };

  const loadAlerts = async ({ forceRefresh = false } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return [];

    if (!forceRefresh && store.hydratedSections.has("alerts")) {
      const local = await shopSqlRepository.queryAlerts(shopId, { limit: 100 });
      store.setSlice("alerts", {
        items: local.items || [],
        loading: false,
        error: "",
      });
      return local.items || [];
    }

    if (!store.getSlice("alerts").items.length) {
      store.setSlice("alerts", { loading: true, error: "" });
    }
    return store.runOnce(`alerts:${shopId}:${forceRefresh}`, async () => {
      try {
        const data = await inventoryService.getAlerts(token, { limit: 100 });
        const items = dedupeById((data.items || []).map(normalizeProduct));
        await shopSqlRepository.replaceAlerts(shopId, items, {
          count: items.length,
        });
        store.hydratedSections.add("alerts");
        store.setSlice("alerts", { items, loading: false, error: "" });
        return items;
      } catch (err) {
        const cached = await shopSqlRepository.queryAlerts(shopId, { limit: 100 });
        if (cached.items.length) {
          store.setSlice("alerts", {
            items: cached.items,
            loading: false,
            error: "",
          });
          return cached.items;
        }
        store.setSlice("alerts", {
          loading: false,
          error: err?.message || "Unable to load alerts",
        });
        throw err;
      }
    });
  };

  const loadStockHistory = async ({ productId = "", forceRefresh = false } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return [];

    const sectionKey = productId ? `stock_movements:${productId}` : "stock_movements";
    if (!forceRefresh && (store.hydratedSections.has("stock_movements") || store.hydratedSections.has(sectionKey))) {
      const local = await shopSqlRepository.queryStockMovements(shopId, {
        productId,
        limit: 100,
      });
      store.setSlice("stockHistory", {
        items: local.items || [],
        loading: false,
        error: "",
      });
      return local.items || [];
    }

    store.setSlice("stockHistory", { loading: true, error: "" });
    return store.runOnce(`${sectionKey}:${shopId}:${forceRefresh}`, async () => {
      try {
        const data = await inventoryService.getStockHistory(token, {
          limit: 100,
          ...(productId ? { productId } : {}),
        });
        const items = dedupeById(data.items || []);
        if (productId) {
          await shopSqlRepository.upsertStockMovements(shopId, items);
        } else {
          await shopSqlRepository.replaceStockMovements(shopId, items, {
            count: items.length,
          });
        }
        store.hydratedSections.add(sectionKey);
        store.setSlice("stockHistory", { items, loading: false, error: "" });
        return items;
      } catch (err) {
        const cached = await shopSqlRepository.queryStockMovements(shopId, {
          productId,
          limit: 100,
        });
        if (cached.items.length) {
          store.setSlice("stockHistory", {
            items: cached.items,
            loading: false,
            error: "",
          });
          return cached.items;
        }
        store.setSlice("stockHistory", {
          loading: false,
          error: err?.message || "Unable to load history",
        });
        throw err;
      }
    });
  };

  const loadProductDetails = async (id, { forceRefresh = false } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId || !id) return null;
    const key = `detail:product:${id}`;

    if (!forceRefresh && store.hydratedDetails.has(key)) {
      const mem = store.detailLru.get(key);
      if (mem) return mem;
      const disk = await shopSqlRepository.getSnapshot(shopId, key);
      if (disk) {
        store.detailLru.set(key, disk);
        return disk;
      }
    }

    if (!forceRefresh && store.hydratedSections.has("products")) {
      const listMatch = store
        .getSlice("inventory")
        .products.find((p) => getId(p) === String(id));
      if (listMatch) {
        store.detailLru.set(key, listMatch);
        await shopSqlRepository.putSnapshot(shopId, key, "detail", listMatch);
        store.hydratedDetails.add(key);
        return listMatch;
      }
    }

    const fresh = normalizeProduct(await inventoryService.getProduct(token, id));
    if (fresh) {
      store.detailLru.set(key, fresh);
      store.hydratedDetails.add(key);
      await Promise.all([
        shopSqlRepository.putSnapshot(shopId, key, "detail", fresh),
        shopSqlRepository.upsertProducts(shopId, [fresh]),
      ]);
    }
    return fresh;
  };

  const refreshSummarySnapshot = async (token, shopId) => {
    try {
      const summary = await inventoryService.getSummary(token);
      await shopSqlRepository.putSnapshot(
        shopId,
        "inventory:summary",
        "core_summary",
        summary,
      );
      store.setSlice("inventory", { summary });
      store.setSlice("home", (prev) => ({
        ...prev,
        data: patchHomeDataForInventory(prev.data, summary),
      }));
      if (store.getSlice("home").data) {
        await shopSqlRepository.putSnapshot(
          shopId,
          "home:overview",
          "core_summary",
          store.getSlice("home").data,
        );
      }
      return summary;
    } catch {
      return store.getSlice("inventory").summary;
    }
  };

  const createProduct = async (body) => {
    const { token, shopId } = requireSession();
    const createdRaw = await inventoryService.createProduct(token, body);
    const created = normalizeProduct(createdRaw);
    if (created && shopId) {
      const cat = store
        .getSlice("inventory")
        .categories.find((c) => getId(c) === String(created.categoryId));
      if (cat && !created.categoryName) {
        created.categoryName = cat.name;
      }
      await shopSqlRepository.upsertProducts(shopId, [created]);
      store.detailLru.set(`detail:product:${created.id}`, created);
      store.hydratedDetails.add(`detail:product:${created.id}`);
      await shopSqlRepository.putSnapshot(
        shopId,
        `detail:product:${created.id}`,
        "detail",
        created,
      );
      await syncAlertsForProduct(shopId, created);

      if (cat) {
        const updatedCat = {
          ...cat,
          productCount: Number(cat.productCount || 0) + 1,
        };
        await shopSqlRepository.upsertCategories(shopId, [updatedCat]);
      }

      const prevSummary = store.getSlice("inventory").summary;
      if (prevSummary) {
        const stockAdd =
          Number(created.quantity || 0) * Number(created.purchasePrice || 0);
        const nextSummary = patchSummaryMetrics(prevSummary, {
          totalActiveProducts: Number(prevSummary.totalActiveProducts || 0) + 1,
          totalStockValuation:
            Number(prevSummary.totalStockValuation || 0) + stockAdd,
          lowStockProductCount:
            Number(prevSummary.lowStockProductCount || 0) +
            (created.stockStatus === "lowStock" ? 1 : 0),
          outOfStockProductCount:
            Number(prevSummary.outOfStockProductCount || 0) +
            (created.stockStatus === "outOfStock" ? 1 : 0),
        });
        await shopSqlRepository.putSnapshot(
          shopId,
          "inventory:summary",
          "core_summary",
          nextSummary,
        );
        store.setSlice("inventory", (prev) => ({
          ...prev,
          summary: nextSummary,
          products: dedupeById([created, ...prev.products]),
          categories: cat
            ? prev.categories.map((c) =>
                getId(c) === getId(cat)
                  ? { ...c, productCount: Number(c.productCount || 0) + 1 }
                  : c,
              )
            : prev.categories,
        }));
        store.setSlice("home", (prev) => ({
          ...prev,
          data: patchHomeDataForInventory(prev.data, nextSummary, created),
        }));
      } else {
        await refreshSummarySnapshot(token, shopId);
      }
      store.hydratedSections.delete("stock_movements");
    }
    return created;
  };

  const updateProduct = async (id, body) => {
    const { token, shopId } = requireSession();
    const updatedRaw = await inventoryService.updateProduct(token, id, body);
    const updated = normalizeProduct(updatedRaw);
    if (updated && shopId) {
      await shopSqlRepository.upsertProducts(shopId, [updated]);
      store.detailLru.set(`detail:product:${updated.id}`, updated);
      store.hydratedDetails.add(`detail:product:${updated.id}`);
      await shopSqlRepository.putSnapshot(
        shopId,
        `detail:product:${updated.id}`,
        "detail",
        updated,
      );
      await syncAlertsForProduct(shopId, updated);
      store.setSlice("inventory", (prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          getId(p) === updated.id ? updated : p,
        ),
      }));
      await refreshSummarySnapshot(token, shopId);
    }
    return updated;
  };

  const archiveProduct = async (id) => {
    const { token, shopId } = requireSession();
    const res = await inventoryService.archiveProduct(token, id);
    if (shopId) {
      await Promise.all([
        shopSqlRepository.deleteProducts(shopId, [id]),
        shopSqlRepository.deleteAlerts(shopId, [id]),
        shopSqlRepository.deleteSnapshotsByPrefix(shopId, `detail:product:${id}`),
      ]);
      store.detailLru.delete(`detail:product:${id}`);
      store.hydratedDetails.delete(`detail:product:${id}`);
      store.setSlice("inventory", (prev) => ({
        ...prev,
        products: prev.products.filter((p) => getId(p) !== String(id)),
      }));
      store.setSlice("alerts", (prev) => ({
        ...prev,
        items: prev.items.filter((p) => getId(p) !== String(id)),
      }));
      await refreshSummarySnapshot(token, shopId);
    }
    return res;
  };

  const createCategory = async (body) => {
    const { token, shopId } = requireSession();
    const created = await inventoryService.createCategory(token, body);
    if (created && shopId) {
      await shopSqlRepository.upsertCategories(shopId, [created]);
      store.setSlice("categories", (prev) => ({
        ...prev,
        items: dedupeById([created, ...prev.items]),
      }));
      store.setSlice("inventory", (prev) => ({
        ...prev,
        categories:
          created.isActive !== false
            ? dedupeById([created, ...prev.categories])
            : prev.categories,
        summary: prev.summary
          ? patchSummaryMetrics(prev.summary, {
              totalActiveCategories:
                Number(prev.summary.totalActiveCategories || 0) + 1,
            })
          : prev.summary,
      }));
    }
    return created;
  };

  const updateCategory = async (id, body) => {
    const { token, shopId } = requireSession();
    const updated = await inventoryService.updateCategory(token, id, body);
    if (updated && shopId) {
      await shopSqlRepository.upsertCategories(shopId, [updated]);
      store.setSlice("categories", (prev) => ({
        ...prev,
        items: prev.items.map((c) => (getId(c) === getId(updated) ? updated : c)),
      }));
      store.setSlice("inventory", (prev) => {
        const nextCats =
          updated.isActive === false
            ? prev.categories.filter((c) => getId(c) !== getId(updated))
            : dedupeById(
                prev.categories.some((c) => getId(c) === getId(updated))
                  ? prev.categories.map((c) =>
                      getId(c) === getId(updated) ? updated : c,
                    )
                  : [...prev.categories, updated],
              );
        return { ...prev, categories: nextCats };
      });
      await refreshSummarySnapshot(token, shopId);
    }
    return updated;
  };

  const deleteCategory = async (id) => {
    const { token, shopId } = requireSession();
    const res = await inventoryService.deleteCategory(token, id);
    if (shopId) {
      await shopSqlRepository.deleteCategories(shopId, [id]);
      store.setSlice("categories", (prev) => ({
        ...prev,
        items: prev.items.filter((c) => getId(c) !== String(id)),
      }));
      store.setSlice("inventory", (prev) => ({
        ...prev,
        categories: prev.categories.filter((c) => getId(c) !== String(id)),
      }));
      await refreshSummarySnapshot(token, shopId);
    }
    return res;
  };

  const applyStockOperationResult = async (operation, payload, result) => {
    const { token, shopId } = requireSession();
    if (!shopId || !result) return result;
    const productId = String(result.productId || payload.productId);
    const localMatch = await shopSqlRepository.queryProducts(shopId, {
      limit: 500,
    });
    const existing =
      localMatch.items.find((p) => getId(p) === productId) ||
      store.getSlice("inventory").products.find((p) => getId(p) === productId);

    if (existing) {
      const extra =
        payload.purchaseCost !== undefined
          ? { purchasePrice: Number(payload.purchaseCost) }
          : {};
      const patched = applyProductQuantityPatch(
        existing,
        result.newQuantity,
        extra,
      );
      await shopSqlRepository.upsertProducts(shopId, [patched]);
      store.detailLru.set(`detail:product:${productId}`, patched);
      await shopSqlRepository.putSnapshot(
        shopId,
        `detail:product:${productId}`,
        "detail",
        patched,
      );
      await syncAlertsForProduct(shopId, patched);
      store.setSlice("inventory", (prev) => ({
        ...prev,
        products: prev.products.map((p) => (getId(p) === productId ? patched : p)),
      }));

      const movement = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        productId,
        productName: existing.name,
        type:
          operation === "in"
            ? "STOCK_IN"
            : operation === "out"
              ? "STOCK_OUT"
              : "STOCK_ADJUSTMENT",
        previousQuantity: result.previousQuantity,
        newQuantity: result.newQuantity,
        unit: existing.unit,
        reason: payload.reason || "",
        notes: payload.notes || "",
        performedByName: "",
        createdAt: new Date().toISOString(),
      };
      await shopSqlRepository.upsertStockMovements(shopId, [movement]);
      if (store.hydratedSections.has("stock_movements")) {
        store.setSlice("stockHistory", (prev) => ({
          ...prev,
          items: dedupeById([movement, ...prev.items]),
        }));
      }
    }
    await refreshSummarySnapshot(token, shopId);
    return result;
  };

  const stockIn = async (payload) => {
    const { token } = requireSession();
    const res = await inventoryService.stockIn(token, payload);
    return applyStockOperationResult("in", payload, res);
  };

  const stockOut = async (payload) => {
    const { token } = requireSession();
    const res = await inventoryService.stockOut(token, payload);
    return applyStockOperationResult("out", payload, res);
  };

  const adjustStock = async (payload) => {
    const { token } = requireSession();
    const res = await inventoryService.adjustStock(token, payload);
    return applyStockOperationResult("adjust", payload, res);
  };

  return {
    loadHome,
    ensureCategoriesHydrated,
    ensureProductsHydrated,
    queryInventoryProducts,
    loadMoreInventoryProducts,
    loadCategories,
    loadAlerts,
    loadStockHistory,
    loadProductDetails,
    createProduct,
    updateProduct,
    archiveProduct,
    createCategory,
    updateCategory,
    deleteCategory,
    stockIn,
    stockOut,
    adjustStock,
  };
}
