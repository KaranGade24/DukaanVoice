import { BoundedLruCache } from "./shopDataHelpers";

export const createInitialState = () => ({
  home: {
    data: null,
    loading: false,
    error: null,
  },
  inventory: {
    summary: null,
    categories: [],
    products: [],
    total: 0,
    page: 1,
    pages: 1,
    loading: false,
    error: "",
  },
  categories: {
    items: [],
    loading: false,
    error: "",
  },
  alerts: {
    items: [],
    loading: false,
    error: "",
  },
  stockHistory: {
    items: [],
    loading: false,
    error: "",
  },
  pos: {
    frequentProducts: [],
    loading: false,
    error: "",
  },
  customers: {
    items: [],
    summary: { totalOutstanding: 0, customersWithBalance: 0 },
    pagination: null,
    loading: false,
    error: "",
  },
  sales: {
    items: [],
    pagination: null,
    loading: false,
    error: false,
  },
  reports: {
    currentKey: "",
    summary: null,
    loading: false,
    error: false,
  },
  suppliers: {
    items: [],
    pickerItems: [],
    pagination: null,
    loading: false,
    error: "",
  },
  purchases: {
    items: [],
    pagination: null,
    loading: false,
    error: "",
  },
  supplierPayments: {
    items: [],
    pagination: null,
    loading: false,
    error: "",
  },
  voice: {
    conversations: [],
    loading: false,
    error: "",
  },
});

export function createShopStore() {
  let state = createInitialState();
  const listenersBySlice = new Map();
  const hydratedSections = new Set();
  const hydratedDetails = new Set();
  const inflight = new Map();
  const detailLru = new BoundedLruCache(12);
  let sessionMeta = { token: null, shopId: null };

  const getSession = () => sessionMeta;

  const setSession = (token, shopId) => {
    const prevShopId = sessionMeta.shopId;
    const prevToken = sessionMeta.token;
    sessionMeta = {
      token: token || null,
      shopId: shopId ? String(shopId) : null,
    };
    if (prevShopId !== sessionMeta.shopId || (!prevToken && sessionMeta.token) || (!sessionMeta.token && prevToken)) {
      reset();
    }
  };

  const getSlice = (sliceName) => state[sliceName];

  const setSlice = (sliceName, updater) => {
    const prev = state[sliceName];
    const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
    if (next === prev) return;
    state = { ...state, [sliceName]: next };
    const listeners = listenersBySlice.get(sliceName);
    if (listeners) {
      for (const listener of listeners) listener();
    }
  };

  const subscribe = (sliceName, listener) => {
    if (!listenersBySlice.has(sliceName)) {
      listenersBySlice.set(sliceName, new Set());
    }
    const set = listenersBySlice.get(sliceName);
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  };

  const reset = () => {
    state = createInitialState();
    hydratedSections.clear();
    hydratedDetails.clear();
    inflight.clear();
    detailLru.clear();
    for (const listeners of listenersBySlice.values()) {
      for (const listener of listeners) listener();
    }
  };

  const runOnce = (key, fn) => {
    if (inflight.has(key)) return inflight.get(key);
    const promise = Promise.resolve()
      .then(fn)
      .finally(() => {
        inflight.delete(key);
      });
    inflight.set(key, promise);
    return promise;
  };

  return {
    getSession,
    setSession,
    getSlice,
    setSlice,
    subscribe,
    reset,
    runOnce,
    hydratedSections,
    hydratedDetails,
    detailLru,
  };
}
