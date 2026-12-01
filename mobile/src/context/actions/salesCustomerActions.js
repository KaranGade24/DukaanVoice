import * as customerService from "../../services/customerService";
import * as saleService from "../../services/saleService";
import shopSqlRepository, {
  dedupeById,
  getId,
} from "../../storage/shopSqlRepository";
import {
  applyProductQuantityPatch,
  monthStartKey,
  patchAlertsArray,
  patchHomeDataForSale,
  todayKey,
} from "../shopDataHelpers";

export function createSalesCustomerActions(store, inventoryActions) {
  const requireSession = () => {
    const { token, shopId } = store.getSession();
    return { token, shopId };
  };

  const applySaleConfirmed = async (sale) => {
    const { shopId } = requireSession();
    if (!shopId || !sale) return sale;

    const saleId = getId(sale);
    const normalizedSale = {
      ...sale,
      id: saleId,
      itemCount:
        sale.itemCount ?? (Array.isArray(sale.items) ? sale.items.length : 0),
      itemNames:
        sale.itemNames ??
        (Array.isArray(sale.items)
          ? sale.items.map((item) => item.productName || item.name).filter(Boolean)
          : []),
      customerName:
        sale.customerName || sale.customer?.name || "",
      customerId: sale.customerId || sale.customer?.id || undefined,
    };

    await shopSqlRepository.upsertSales(shopId, [normalizedSale]);
    if (saleId) {
      store.detailLru.set(`detail:sale:${saleId}`, normalizedSale);
      store.hydratedDetails.add(`detail:sale:${saleId}`);
      await shopSqlRepository.putSnapshot(
        shopId,
        `detail:sale:${saleId}`,
        "detail",
        normalizedSale,
      );
    }

    if (store.hydratedSections.has("sales")) {
      store.setSlice("sales", (prev) => ({
        ...prev,
        items: dedupeById([normalizedSale, ...prev.items]),
        pagination: prev.pagination
          ? {
              ...prev.pagination,
              total: Number(prev.pagination.total || 0) + 1,
            }
          : prev.pagination,
      }));
    }

    const updatedProducts = [];
    if (Array.isArray(sale.items) && sale.items.length) {
      const localProds = await shopSqlRepository.queryProducts(shopId, {
        limit: 500,
      });
      const byId = new Map(
        (localProds.items || []).map((p) => [getId(p), p]),
      );
      for (const line of sale.items) {
        const pid = String(line.productId || "");
        const existing = byId.get(pid);
        if (!existing) continue;
        const patched = applyProductQuantityPatch(
          existing,
          Number(existing.quantity || 0) - Number(line.quantity || 0),
        );
        updatedProducts.push(patched);
      }
      if (updatedProducts.length) {
        await shopSqlRepository.upsertProducts(shopId, updatedProducts);
        for (const prod of updatedProducts) {
          store.detailLru.set(`detail:product:${prod.id}`, prod);
          await shopSqlRepository.putSnapshot(
            shopId,
            `detail:product:${prod.id}`,
            "detail",
            prod,
          );
          if (
            prod.stockStatus === "lowStock" ||
            prod.stockStatus === "outOfStock"
          ) {
            await shopSqlRepository.upsertAlerts(shopId, [prod]);
          } else {
            await shopSqlRepository.deleteAlerts(shopId, [prod.id]);
          }
        }
        const updatedMap = new Map(updatedProducts.map((p) => [p.id, p]));
        store.setSlice("inventory", (prev) => ({
          ...prev,
          products: prev.products.map((p) => updatedMap.get(getId(p)) || p),
        }));
        if (store.hydratedSections.has("alerts")) {
          store.setSlice("alerts", (prev) => {
            let nextAlerts = prev.items;
            for (const p of updatedProducts) {
              nextAlerts = patchAlertsArray(nextAlerts, p);
            }
            return { ...prev, items: nextAlerts };
          });
        }
      }
    }

    const customerId = normalizedSale.customerId;
    if (customerId && Number(normalizedSale.balanceDue || 0) > 0) {
      const localCustomers = await shopSqlRepository.queryCustomers(shopId, {
        limit: 500,
      });
      const existingCustomer = (localCustomers.items || []).find(
        (c) => getId(c) === String(customerId),
      );
      if (existingCustomer) {
        const prevBal = Number(existingCustomer.outstandingBalance || 0);
        const addedDue = Number(normalizedSale.balanceDue || 0);
        const updatedCustomer = {
          ...existingCustomer,
          outstandingBalance: prevBal + addedDue,
        };
        await shopSqlRepository.upsertCustomers(shopId, [updatedCustomer]);
        store.setSlice("customers", (prev) => ({
          ...prev,
          items: prev.items.map((c) =>
            getId(c) === String(customerId) ? updatedCustomer : c,
          ),
          summary: {
            totalOutstanding:
              Number(prev.summary?.totalOutstanding || 0) + addedDue,
            customersWithBalance:
              Number(prev.summary?.customersWithBalance || 0) +
              (prevBal <= 0 ? 1 : 0),
          },
        }));
      }
      store.detailLru.delete(`detail:customer:${customerId}`);
      store.hydratedDetails.delete(`detail:customer:${customerId}`);
      await shopSqlRepository.deleteSnapshotsByPrefix(
        shopId,
        `detail:customer:${customerId}`,
      );
    }

    const nextHomeData = patchHomeDataForSale(
      store.getSlice("home").data,
      normalizedSale,
      updatedProducts,
    );
    if (nextHomeData) {
      store.setSlice("home", { data: nextHomeData });
      await shopSqlRepository.putSnapshot(
        shopId,
        "home:overview",
        "core_summary",
        nextHomeData,
      );
    }

    store.hydratedDetails.delete("reports");
    for (const k of Array.from(store.hydratedDetails)) {
      if (k.startsWith("reports:")) store.hydratedDetails.delete(k);
    }
    store.detailLru.deleteByPrefix("reports:");
    await shopSqlRepository.deleteSnapshotsByPrefix(shopId, "reports:");

    return normalizedSale;
  };

  const loadPosCatalog = async ({ forceRefresh = false } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return null;

    store.setSlice("pos", { loading: true, error: "" });
    try {
      await Promise.all([
        inventoryActions.ensureProductsHydrated({ forceRefresh }),
        inventoryActions.ensureCategoriesHydrated({ forceRefresh }),
      ]);

      const [prodRes, catRes] = await Promise.all([
        shopSqlRepository.queryProducts(shopId, { limit: 200 }),
        shopSqlRepository.queryCategories(shopId, {
          includeInactive: false,
          limit: 200,
        }),
      ]);

      let frequentItems = [];
      if (!forceRefresh && store.hydratedSections.has("pos_frequent")) {
        const snap = await shopSqlRepository.getSnapshot(
          shopId,
          "pos:frequent",
        );
        frequentItems = Array.isArray(snap) ? snap : [];
      } else {
        const frequent = await saleService
          .getFrequentlySoldProducts(token, { periodDays: 30, limit: 8 })
          .catch(() => ({ items: [] }));
        frequentItems = dedupeById(frequent?.items || []);
        await shopSqlRepository.putSnapshot(
          shopId,
          "pos:frequent",
          "core_summary",
          frequentItems,
        );
        store.hydratedSections.add("pos_frequent");
      }

      const productsById = new Map(
        (prodRes.items || []).map((p) => [getId(p), p]),
      );
      const resolvedFrequent = frequentItems.map(
        (item) => productsById.get(getId(item)) || item,
      );

      store.setSlice("inventory", {
        products: prodRes.items || [],
        categories: catRes.items || [],
      });
      store.setSlice("pos", {
        frequentProducts: resolvedFrequent,
        loading: false,
        error: "",
      });
      return {
        products: prodRes.items || [],
        categories: catRes.items || [],
        frequentProducts: resolvedFrequent,
      };
    } catch (err) {
      store.setSlice("pos", {
        loading: false,
        error: err?.message || "Failed to load POS catalog",
      });
      throw err;
    }
  };

  const createSale = async (payload, idempotencyKey) => {
    const { token } = requireSession();
    const sale = await saleService.createSale(token, payload, idempotencyKey);
    await applySaleConfirmed(sale);
    return sale;
  };

  const ensureCustomersHydrated = async ({ forceRefresh = false } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return { summary: { totalOutstanding: 0, customersWithBalance: 0 }, meta: { serverPage: 1, serverPages: 1 } };

    if (!forceRefresh && store.hydratedSections.has("customers")) {
      const [summary, syncState] = await Promise.all([
        shopSqlRepository.getSnapshot(shopId, "customers:summary"),
        shopSqlRepository.getSyncState(shopId, "customers"),
      ]);
      return {
        summary: summary || { totalOutstanding: 0, customersWithBalance: 0 },
        meta: syncState?.meta || { serverPage: 1, serverPages: 1 },
      };
    }

    return store.runOnce(`customers:${shopId}:${forceRefresh}`, async () => {
      try {
        const result = await customerService.getCustomers(token, {
          page: 1,
          limit: 50,
        });
        const items = dedupeById(result.items || []);
        const summary = result.summary || {
          totalOutstanding: 0,
          customersWithBalance: 0,
        };
        const meta = {
          serverPage: Number(result.pagination?.page || 1),
          serverPages: Number(result.pagination?.pages || 1),
          serverTotal: Number(result.pagination?.total || items.length),
          limit: Number(result.pagination?.limit || 50),
        };
        await Promise.all([
          shopSqlRepository.replaceCustomers(shopId, items, meta),
          shopSqlRepository.putSnapshot(
            shopId,
            "customers:summary",
            "core_summary",
            summary,
          ),
        ]);
        store.hydratedSections.add("customers");
        return { summary, meta };
      } catch (err) {
        const [summary, cached] = await Promise.all([
          shopSqlRepository.getSnapshot(shopId, "customers:summary"),
          shopSqlRepository.queryCustomers(shopId, { limit: 1 }),
        ]);
        if (cached.total > 0) {
          return {
            summary: summary || { totalOutstanding: 0, customersWithBalance: 0 },
            meta: { serverPage: 1, serverPages: 1, serverTotal: cached.total },
          };
        }
        throw err;
      }
    });
  };

  const loadCustomers = async ({
    search = "",
    filter = "all",
    limit = 25,
    page = 1,
    forceRefresh = false,
  } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return null;

    if (!store.getSlice("customers").items.length) {
      store.setSlice("customers", { loading: true, error: "" });
    }
    try {
      const { summary, meta } = await ensureCustomersHydrated({ forceRefresh });
      const local = await shopSqlRepository.queryCustomers(shopId, {
        search,
        filter,
        limit: page * limit,
        offset: 0,
      });
      const localPages = Math.max(1, Math.ceil((local.total || 0) / limit));
      const hasMoreServer = (meta.serverPage || 1) < (meta.serverPages || 1);
      const pagination = {
        page,
        limit,
        total: hasMoreServer
          ? Math.max(local.total || 0, meta.serverTotal || 0)
          : local.total || 0,
        pages: hasMoreServer
          ? Math.max(localPages + 1, meta.serverPages || 1)
          : localPages,
      };
      store.setSlice("customers", {
        items: local.items || [],
        summary,
        pagination,
        loading: false,
        error: "",
      });
      return { items: local.items || [], summary, pagination };
    } catch (err) {
      store.setSlice("customers", {
        loading: false,
        error: err?.message || "Unable to load customers",
      });
      throw err;
    }
  };

  const loadMoreCustomers = async ({
    search = "",
    filter = "all",
    currentPage = 1,
    limit = 25,
  } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return null;

    const syncState = await shopSqlRepository.getSyncState(shopId, "customers");
    const meta = syncState?.meta || { serverPage: 1, serverPages: 1 };
    const nextPage = currentPage + 1;

    const localAfter = await shopSqlRepository.queryCustomers(shopId, {
      search,
      filter,
      limit: nextPage * limit,
      offset: 0,
    });
    if (localAfter.items.length > currentPage * limit || meta.serverPage >= meta.serverPages) {
      return loadCustomers({ search, filter, limit, page: nextPage });
    }

    const nextServerPage = (meta.serverPage || 1) + 1;
    const res = await customerService.getCustomers(token, {
      page: nextServerPage,
      limit: meta.limit || 50,
    });
    const newItems = dedupeById(res.items || []);
    await shopSqlRepository.upsertCustomers(shopId, newItems);
    const updatedMeta = {
      serverPage: Number(res.pagination?.page || nextServerPage),
      serverPages: Number(res.pagination?.pages || meta.serverPages),
      serverTotal: Number(res.pagination?.total || meta.serverTotal || 0),
      limit: Number(res.pagination?.limit || meta.limit || 50),
    };
    await shopSqlRepository.setSyncState(shopId, "customers", true, updatedMeta);
    return loadCustomers({ search, filter, limit, page: nextPage });
  };

  const loadCustomerDetails = async (customerId, { forceRefresh = false } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId || !customerId) return null;
    const key = `detail:customer:${customerId}`;
    if (!forceRefresh && store.hydratedDetails.has(key)) {
      const mem = store.detailLru.get(key);
      if (mem) return mem;
      const disk = await shopSqlRepository.getSnapshot(shopId, key);
      if (disk) {
        store.detailLru.set(key, disk);
        return disk;
      }
    }
    const fresh = await customerService.getCustomer(token, customerId);
    if (fresh) {
      store.detailLru.set(key, fresh);
      store.hydratedDetails.add(key);
      await Promise.all([
        shopSqlRepository.putSnapshot(shopId, key, "detail", fresh),
        shopSqlRepository.upsertCustomers(shopId, [fresh]),
      ]);
    }
    return fresh;
  };

  const createCustomer = async (body) => {
    const { token, shopId } = requireSession();
    const created = await customerService.createCustomer(token, body);
    if (created && shopId) {
      await shopSqlRepository.upsertCustomers(shopId, [created]);
      store.setSlice("customers", (prev) => ({
        ...prev,
        items: dedupeById([created, ...prev.items]),
      }));
    }
    return created;
  };

  const updateCustomer = async (customerId, body) => {
    const { token, shopId } = requireSession();
    const updated = await customerService.updateCustomer(token, customerId, body);
    if (updated && shopId) {
      await shopSqlRepository.upsertCustomers(shopId, [updated]);
      const key = `detail:customer:${customerId}`;
      const existingDetail =
        store.detailLru.get(key) ||
        (await shopSqlRepository.getSnapshot(shopId, key));
      const mergedDetail = existingDetail
        ? { ...existingDetail, ...updated }
        : updated;
      store.detailLru.set(key, mergedDetail);
      store.hydratedDetails.add(key);
      await shopSqlRepository.putSnapshot(shopId, key, "detail", mergedDetail);
      store.setSlice("customers", (prev) => ({
        ...prev,
        items: prev.items.map((c) =>
          getId(c) === String(customerId) ? { ...c, ...updated } : c,
        ),
      }));
      return mergedDetail;
    }
    return updated;
  };

  const recordCreditPayment = async (saleId, amount, customerIdHint = "") => {
    const { token, shopId } = requireSession();
    const res = await saleService.recordCreditPayment(token, saleId, amount);
    if (shopId) {
      const saleKey = `detail:sale:${saleId}`;
      const existingSale =
        store.detailLru.get(saleKey) ||
        (await shopSqlRepository.getSnapshot(shopId, saleKey)) ||
        store.getSlice("sales").items.find((s) => getId(s) === String(saleId));
      const updatedSale = res?.sale ||
        (existingSale
          ? {
              ...existingSale,
              balanceDue: Math.max(
                0,
                Number(existingSale.balanceDue || 0) - Number(amount),
              ),
              amountReceived:
                Number(existingSale.amountReceived || 0) + Number(amount),
            }
          : null);
      if (updatedSale) {
        await shopSqlRepository.upsertSales(shopId, [updatedSale]);
        store.detailLru.set(saleKey, updatedSale);
        await shopSqlRepository.putSnapshot(shopId, saleKey, "detail", updatedSale);
        store.setSlice("sales", (prev) => ({
          ...prev,
          items: prev.items.map((s) =>
            getId(s) === String(saleId) ? { ...s, ...updatedSale } : s,
          ),
        }));
      }

      const cid = String(
        customerIdHint ||
          updatedSale?.customerId ||
          updatedSale?.customer?.id ||
          "",
      );
      if (cid) {
        const custKey = `detail:customer:${cid}`;
        const freshCustomer = await customerService
          .getCustomer(token, cid)
          .catch(() => null);
        if (freshCustomer) {
          store.detailLru.set(custKey, freshCustomer);
          store.hydratedDetails.add(custKey);
          await Promise.all([
            shopSqlRepository.putSnapshot(shopId, custKey, "detail", freshCustomer),
            shopSqlRepository.upsertCustomers(shopId, [freshCustomer]),
          ]);
          store.setSlice("customers", (prev) => ({
            ...prev,
            items: prev.items.map((c) =>
              getId(c) === cid ? { ...c, ...freshCustomer } : c,
            ),
            summary: {
              ...prev.summary,
              totalOutstanding: Math.max(
                0,
                Number(prev.summary?.totalOutstanding || 0) - Number(amount),
              ),
            },
          }));
        }
      }
      store.detailLru.deleteByPrefix("reports:");
      await shopSqlRepository.deleteSnapshotsByPrefix(shopId, "reports:");
    }
    return res;
  };

  const ensureSalesHydrated = async ({
    from,
    to,
    forceRefresh = false,
  } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return { meta: { serverPage: 1, serverPages: 1 } };

    const targetFrom = from || monthStartKey();
    const targetTo = to || todayKey();

    if (!forceRefresh && store.hydratedSections.has("sales")) {
      const syncState = await shopSqlRepository.getSyncState(shopId, "sales");
      const meta = syncState?.meta || {};
      const inSyncedRange =
        (!meta.syncedFrom || targetFrom >= meta.syncedFrom) &&
        (!meta.syncedTo || targetTo <= meta.syncedTo);
      if (inSyncedRange) {
        return { meta };
      }
    }

    return store.runOnce(
      `sales:${shopId}:${targetFrom}:${targetTo}:${forceRefresh}`,
      async () => {
        try {
          const result = await saleService.getSales(token, {
            from: targetFrom,
            to: targetTo,
            page: 1,
            limit: 50,
          });
          const items = dedupeById(result.items || []);
          const existingSync = await shopSqlRepository.getSyncState(
            shopId,
            "sales",
          );
          const prevMeta = existingSync?.meta || {};
          const meta = {
            syncedFrom:
              !forceRefresh && prevMeta.syncedFrom && prevMeta.syncedFrom < targetFrom
                ? prevMeta.syncedFrom
                : targetFrom,
            syncedTo:
              !forceRefresh && prevMeta.syncedTo && prevMeta.syncedTo > targetTo
                ? prevMeta.syncedTo
                : targetTo,
            serverPage: Number(result.pagination?.page || 1),
            serverPages: Number(result.pagination?.pages || 1),
            serverTotal: Number(result.pagination?.total || items.length),
            limit: Number(result.pagination?.limit || 50),
          };
          if (forceRefresh || !store.hydratedSections.has("sales")) {
            await shopSqlRepository.replaceSales(shopId, items, meta);
          } else {
            await shopSqlRepository.upsertSales(shopId, items);
            await shopSqlRepository.setSyncState(shopId, "sales", true, meta);
          }
          store.hydratedSections.add("sales");
          return { meta };
        } catch (err) {
          const cached = await shopSqlRepository.querySales(shopId, { limit: 1 });
          if (cached.total > 0) {
            return { meta: { serverPage: 1, serverPages: 1, serverTotal: cached.total } };
          }
          throw err;
        }
      },
    );
  };

  const loadSales = async ({
    from,
    to,
    search = "",
    paymentMethod = "",
    page = 1,
    limit = 20,
    forceRefresh = false,
  } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return null;

    if (!store.getSlice("sales").items.length) {
      store.setSlice("sales", { loading: true, error: false });
    }
    try {
      const { meta } = await ensureSalesHydrated({ from, to, forceRefresh });
      const local = await shopSqlRepository.querySales(shopId, {
        from,
        to,
        search,
        paymentMethod,
        limit: page * limit,
        offset: 0,
      });
      const localPages = Math.max(1, Math.ceil((local.total || 0) / limit));
      const hasMoreServer = (meta.serverPage || 1) < (meta.serverPages || 1);
      const pagination = {
        page,
        limit,
        total: hasMoreServer
          ? Math.max(local.total || 0, meta.serverTotal || 0)
          : local.total || 0,
        pages: hasMoreServer
          ? Math.max(localPages + 1, meta.serverPages || 1)
          : localPages,
      };
      store.setSlice("sales", {
        items: local.items || [],
        pagination,
        loading: false,
        error: false,
      });
      return { items: local.items || [], pagination };
    } catch (err) {
      store.setSlice("sales", { loading: false, error: true });
      throw err;
    }
  };

  const loadMoreSales = async ({
    from,
    to,
    search = "",
    paymentMethod = "",
    currentPage = 1,
    limit = 20,
  } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return null;

    const syncState = await shopSqlRepository.getSyncState(shopId, "sales");
    const meta = syncState?.meta || { serverPage: 1, serverPages: 1 };
    const nextPage = currentPage + 1;

    const localAfter = await shopSqlRepository.querySales(shopId, {
      from,
      to,
      search,
      paymentMethod,
      limit: nextPage * limit,
      offset: 0,
    });
    if (localAfter.items.length > currentPage * limit || meta.serverPage >= meta.serverPages) {
      return loadSales({ from, to, search, paymentMethod, page: nextPage, limit });
    }

    const nextServerPage = (meta.serverPage || 1) + 1;
    const next = await saleService.getSales(token, {
      from: meta.syncedFrom || from,
      to: meta.syncedTo || to,
      page: nextServerPage,
      limit: meta.limit || 50,
    });
    await shopSqlRepository.upsertSales(shopId, dedupeById(next.items || []));
    await shopSqlRepository.setSyncState(shopId, "sales", true, {
      ...meta,
      serverPage: Number(next.pagination?.page || nextServerPage),
      serverPages: Number(next.pagination?.pages || meta.serverPages),
      serverTotal: Number(next.pagination?.total || meta.serverTotal || 0),
    });
    return loadSales({ from, to, search, paymentMethod, page: nextPage, limit });
  };

  const loadSaleDetails = async (saleId, { forceRefresh = false } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId || !saleId) return null;
    const key = `detail:sale:${saleId}`;
    if (!forceRefresh && store.hydratedDetails.has(key)) {
      const mem = store.detailLru.get(key);
      if (mem) return mem;
      const disk = await shopSqlRepository.getSnapshot(shopId, key);
      if (disk) {
        store.detailLru.set(key, disk);
        return disk;
      }
    }
    const fresh = await saleService.getSaleDetails(token, saleId);
    if (fresh) {
      store.detailLru.set(key, fresh);
      store.hydratedDetails.add(key);
      await shopSqlRepository.putSnapshot(shopId, key, "detail", fresh);
    }
    return fresh;
  };

  const loadReports = async (range, { forceRefresh = false } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId || !range?.from || !range?.to) return null;
    const periodKey = `reports:${range.from}_${range.to}`;

    if (!forceRefresh && store.hydratedDetails.has(periodKey)) {
      const mem = store.detailLru.get(periodKey);
      if (mem) {
        store.setSlice("reports", {
          currentKey: periodKey,
          summary: mem,
          loading: false,
          error: false,
        });
        return mem;
      }
      const disk = await shopSqlRepository.getSnapshot(shopId, periodKey);
      if (disk) {
        store.detailLru.set(periodKey, disk);
        store.setSlice("reports", {
          currentKey: periodKey,
          summary: disk,
          loading: false,
          error: false,
        });
        return disk;
      }
    }

    store.setSlice("reports", { currentKey: periodKey, loading: true, error: false });
    try {
      const result = await saleService.getSalesSummary(token, range);
      store.detailLru.set(periodKey, result);
      store.hydratedDetails.add(periodKey);
      await shopSqlRepository.putSnapshot(shopId, periodKey, "report", result);
      store.setSlice("reports", {
        currentKey: periodKey,
        summary: result,
        loading: false,
        error: false,
      });
      return result;
    } catch (err) {
      const disk = await shopSqlRepository.getSnapshot(shopId, periodKey);
      if (disk) {
        store.detailLru.set(periodKey, disk);
        store.setSlice("reports", {
          currentKey: periodKey,
          summary: disk,
          loading: false,
          error: false,
        });
        return disk;
      }
      store.setSlice("reports", { loading: false, error: true });
      throw err;
    }
  };

  return {
    applySaleConfirmed,
    loadPosCatalog,
    createSale,
    loadCustomers,
    loadMoreCustomers,
    loadCustomerDetails,
    createCustomer,
    updateCustomer,
    recordCreditPayment,
    loadSales,
    loadMoreSales,
    loadSaleDetails,
    loadReports,
  };
}
