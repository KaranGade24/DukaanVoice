import * as supplierService from "../../services/supplierService";
import * as purchaseService from "../../services/purchaseService";
import * as supplierPaymentService from "../../services/supplierPaymentService";
import shopSqlRepository, {
  dedupeById,
  getId,
} from "../../storage/shopSqlRepository";
import { applyProductQuantityPatch, patchAlertsArray } from "../shopDataHelpers";

export function createSupplierPurchaseActions(store) {
  const requireSession = () => {
    const { token, shopId } = store.getSession();
    return { token, shopId };
  };

  // Suppliers
  const loadSuppliers = async ({
    search = "",
    isActive = "true",
    limit = 20,
    page = 1,
    forceRefresh = false,
  } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return null;

    if (!store.getSlice("suppliers").items.length) {
      store.setSlice("suppliers", { loading: true, error: "" });
    }
    try {
      if (forceRefresh || !store.hydratedSections.has("suppliers")) {
        const res = await supplierService.listSuppliers(token, {
          page: 1,
          limit: 100,
          isActive: "all",
        });
        const items = dedupeById(res.items || []);
        await shopSqlRepository.replaceSuppliers(shopId, items, {
          count: items.length,
        });
        store.hydratedSections.add("suppliers");
      }

      const local = await shopSqlRepository.querySuppliers(shopId, {
        search,
        isActive,
        limit: page * limit,
        offset: 0,
      });
      const localPages = Math.max(1, Math.ceil((local.total || 0) / limit));
      const pagination = {
        page,
        limit,
        total: local.total || 0,
        pages: localPages,
      };
      store.setSlice("suppliers", {
        items: local.items || [],
        pagination,
        loading: false,
        error: "",
      });
      return { items: local.items || [], pagination };
    } catch (err) {
      store.setSlice("suppliers", {
        loading: false,
        error: err?.message || "Unable to load suppliers",
      });
      throw err;
    }
  };

  const loadSupplierDetails = async (supplierId, { forceRefresh = false } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId || !supplierId) return null;
    const key = `detail:supplier:${supplierId}`;
    if (!forceRefresh && store.hydratedDetails.has(key)) {
      const mem = store.detailLru.get(key);
      if (mem) return mem;
      const disk = await shopSqlRepository.getSnapshot(shopId, key);
      if (disk) {
        store.detailLru.set(key, disk);
        return disk;
      }
    }
    const fresh = await supplierService.getSupplier(token, supplierId);
    if (fresh) {
      store.detailLru.set(key, fresh);
      store.hydratedDetails.add(key);
      await Promise.all([
        shopSqlRepository.putSnapshot(shopId, key, "detail", fresh),
        shopSqlRepository.upsertSuppliers(shopId, [fresh]),
      ]);
    }
    return fresh;
  };

  const createSupplier = async (body) => {
    const { token, shopId } = requireSession();
    const created = await supplierService.createSupplier(token, body);
    if (created && shopId) {
      await shopSqlRepository.upsertSuppliers(shopId, [created]);
      store.setSlice("suppliers", (prev) => ({
        ...prev,
        items: dedupeById([created, ...prev.items]),
      }));
    }
    return created;
  };

  const updateSupplier = async (supplierId, body) => {
    const { token, shopId } = requireSession();
    const updated = await supplierService.updateSupplier(token, supplierId, body);
    if (updated && shopId) {
      await shopSqlRepository.upsertSuppliers(shopId, [updated]);
      const key = `detail:supplier:${supplierId}`;
      const existingDetail =
        store.detailLru.get(key) ||
        (await shopSqlRepository.getSnapshot(shopId, key));
      const mergedDetail = existingDetail
        ? { ...existingDetail, ...updated }
        : updated;
      store.detailLru.set(key, mergedDetail);
      store.hydratedDetails.add(key);
      await shopSqlRepository.putSnapshot(shopId, key, "detail", mergedDetail);
      store.setSlice("suppliers", (prev) => ({
        ...prev,
        items: prev.items.map((s) =>
          getId(s) === String(supplierId) ? { ...s, ...updated } : s,
        ),
      }));
      return mergedDetail;
    }
    return updated;
  };

  const archiveSupplier = async (supplierId) => {
    const { token, shopId } = requireSession();
    const res = await supplierService.archiveSupplier(token, supplierId);
    if (shopId) {
      store.detailLru.delete(`detail:supplier:${supplierId}`);
      store.hydratedDetails.delete(`detail:supplier:${supplierId}`);
      await shopSqlRepository.deleteSnapshotsByPrefix(
        shopId,
        `detail:supplier:${supplierId}`,
      );
      await loadSuppliers({ forceRefresh: true });
    }
    return res;
  };

  // Purchases
  const loadPurchases = async ({
    search = "",
    status = "",
    supplierId = "",
    from = "",
    to = "",
    page = 1,
    limit = 20,
    forceRefresh = false,
  } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return null;

    if (!store.getSlice("purchases").items.length) {
      store.setSlice("purchases", { loading: true, error: "" });
    }
    try {
      if (forceRefresh || !store.hydratedSections.has("purchases")) {
        const res = await purchaseService.listPurchases(token, {
          page: 1,
          limit: 100,
        });
        const items = dedupeById(res.items || []);
        await shopSqlRepository.replacePurchases(shopId, items, {
          count: items.length,
        });
        store.hydratedSections.add("purchases");
      }

      const local = await shopSqlRepository.queryPurchases(shopId, {
        search,
        paymentStatus: status,
        supplierId,
        from,
        to,
        limit: page * limit,
        offset: 0,
      });
      const localPages = Math.max(1, Math.ceil((local.total || 0) / limit));
      const pagination = {
        page,
        limit,
        total: local.total || 0,
        pages: localPages,
      };
      store.setSlice("purchases", {
        items: local.items || [],
        pagination,
        loading: false,
        error: "",
      });
      return { items: local.items || [], pagination };
    } catch (err) {
      store.setSlice("purchases", {
        loading: false,
        error: err?.message || "Unable to load purchases",
      });
      throw err;
    }
  };

  const loadPurchaseDetails = async (purchaseId, { forceRefresh = false } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId || !purchaseId) return null;
    const key = `detail:purchase:${purchaseId}`;
    if (!forceRefresh && store.hydratedDetails.has(key)) {
      const mem = store.detailLru.get(key);
      if (mem) return mem;
      const disk = await shopSqlRepository.getSnapshot(shopId, key);
      if (disk) {
        store.detailLru.set(key, disk);
        return disk;
      }
    }
    const fresh = await purchaseService.getPurchase(token, purchaseId);
    if (fresh) {
      store.detailLru.set(key, fresh);
      store.hydratedDetails.add(key);
      await shopSqlRepository.putSnapshot(shopId, key, "detail", fresh);
    }
    return fresh;
  };

  const createPurchase = async (payload, idempotencyKey) => {
    const { token, shopId } = requireSession();
    const purchase = await purchaseService.createPurchase(
      token,
      payload,
      idempotencyKey,
    );
    if (purchase && shopId) {
      await shopSqlRepository.upsertPurchases(shopId, [purchase]);
      store.hydratedSections.delete("purchases");
      // Adjust product stock quantities if purchase posted
      if (purchase.status === "POSTED" && Array.isArray(purchase.items)) {
        const localProds = await shopSqlRepository.queryProducts(shopId, {
          limit: 500,
        });
        const byId = new Map(
          (localProds.items || []).map((p) => [getId(p), p]),
        );
        const updatedProducts = [];
        for (const line of purchase.items) {
          const pid = String(line.productId || "");
          const existing = byId.get(pid);
          if (!existing) continue;
          const patched = applyProductQuantityPatch(
            existing,
            Number(existing.quantity || 0) + Number(line.quantity || 0),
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
        }
      }
    }
    return purchase;
  };

  const cancelPurchase = async (purchaseId, reason) => {
    const { token, shopId } = requireSession();
    const res = await purchaseService.cancelPurchase(token, purchaseId, reason);
    if (shopId) {
      store.detailLru.delete(`detail:purchase:${purchaseId}`);
      store.hydratedDetails.delete(`detail:purchase:${purchaseId}`);
      await shopSqlRepository.deleteSnapshotsByPrefix(
        shopId,
        `detail:purchase:${purchaseId}`,
      );
      store.hydratedSections.delete("purchases");
    }
    return res;
  };

  // Supplier Payments
  const loadSupplierPayments = async ({
    paymentMethod = "",
    supplierId = "",
    from = "",
    to = "",
    page = 1,
    limit = 20,
    forceRefresh = false,
  } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return null;

    if (!store.getSlice("supplierPayments").items.length) {
      store.setSlice("supplierPayments", { loading: true, error: "" });
    }
    try {
      if (forceRefresh || !store.hydratedSections.has("supplierPayments")) {
        const res = await supplierPaymentService.listSupplierPayments(token, {
          page: 1,
          limit: 100,
        });
        const items = dedupeById(res.items || []);
        await shopSqlRepository.replaceSupplierPayments(shopId, items, {
          count: items.length,
        });
        store.hydratedSections.add("supplierPayments");
      }

      const local = await shopSqlRepository.querySupplierPayments(shopId, {
        paymentMethod,
        supplierId,
        from,
        to,
        limit: page * limit,
        offset: 0,
      });
      const localPages = Math.max(1, Math.ceil((local.total || 0) / limit));
      const pagination = {
        page,
        limit,
        total: local.total || 0,
        pages: localPages,
      };
      store.setSlice("supplierPayments", {
        items: local.items || [],
        pagination,
        loading: false,
        error: "",
      });
      return { items: local.items || [], pagination };
    } catch (err) {
      store.setSlice("supplierPayments", {
        loading: false,
        error: err?.message || "Unable to load supplier payments",
      });
      throw err;
    }
  };

  const recordPurchasePayment = async (purchaseId, payload, idempotencyKey) => {
    const { token, shopId } = requireSession();
    const res = await purchaseService.recordPurchasePayment(
      token,
      purchaseId,
      payload,
      idempotencyKey,
    );
    if (shopId) {
      store.detailLru.delete(`detail:purchase:${purchaseId}`);
      store.hydratedDetails.delete(`detail:purchase:${purchaseId}`);
      store.hydratedSections.delete("purchases");
      store.hydratedSections.delete("supplierPayments");
    }
    return res;
  };

  return {
    loadSuppliers,
    loadSupplierDetails,
    createSupplier,
    updateSupplier,
    archiveSupplier,
    loadPurchases,
    loadPurchaseDetails,
    createPurchase,
    cancelPurchase,
    loadSupplierPayments,
    recordPurchasePayment,
  };
}
