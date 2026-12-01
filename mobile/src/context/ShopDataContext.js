import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "./AuthContext";
import { createShopStore } from "./createShopStore";
import { createInventoryActions } from "./actions/inventoryActions";
import { createSalesCustomerActions } from "./actions/salesCustomerActions";
import { createSupplierPurchaseActions } from "./actions/supplierPurchaseActions";
import { createVoiceActions } from "./actions/voiceActions";
import shopSqlRepository from "../storage/shopSqlRepository";

const ShopDataContext = createContext(null);
const globalStore = createShopStore();

export function ShopDataProvider({ children }) {
  const { token, shop } = useAuth();
  const shopId = shop?.id || shop?._id || null;

  // React state mirroring slices so components re-render cleanly when updated
  const [homeState, setHomeState] = useState(() => globalStore.getSlice("home"));
  const [inventoryState, setInventoryState] = useState(() => globalStore.getSlice("inventory"));
  const [categoriesState, setCategoriesState] = useState(() => globalStore.getSlice("categories"));
  const [alertsState, setAlertsState] = useState(() => globalStore.getSlice("alerts"));
  const [stockHistoryState, setStockHistoryState] = useState(() => globalStore.getSlice("stockHistory"));
  const [posState, setPosState] = useState(() => globalStore.getSlice("pos"));
  const [customersState, setCustomersState] = useState(() => globalStore.getSlice("customers"));
  const [salesState, setSalesState] = useState(() => globalStore.getSlice("sales"));
  const [reportsState, setReportsState] = useState(() => globalStore.getSlice("reports"));
  const [suppliersState, setSuppliersState] = useState(() => globalStore.getSlice("suppliers"));
  const [purchasesState, setPurchasesState] = useState(() => globalStore.getSlice("purchases"));
  const [supplierPaymentsState, setSupplierPaymentsState] = useState(() => globalStore.getSlice("supplierPayments"));
  const [voiceState, setVoiceState] = useState(() => globalStore.getSlice("voice"));

  useEffect(() => {
    globalStore.setSession(token, shopId);
  }, [token, shopId]);

  useEffect(() => {
    const unsubs = [
      globalStore.subscribe("home", () => setHomeState(globalStore.getSlice("home"))),
      globalStore.subscribe("inventory", () => setInventoryState(globalStore.getSlice("inventory"))),
      globalStore.subscribe("categories", () => setCategoriesState(globalStore.getSlice("categories"))),
      globalStore.subscribe("alerts", () => setAlertsState(globalStore.getSlice("alerts"))),
      globalStore.subscribe("stockHistory", () => setStockHistoryState(globalStore.getSlice("stockHistory"))),
      globalStore.subscribe("pos", () => setPosState(globalStore.getSlice("pos"))),
      globalStore.subscribe("customers", () => setCustomersState(globalStore.getSlice("customers"))),
      globalStore.subscribe("sales", () => setSalesState(globalStore.getSlice("sales"))),
      globalStore.subscribe("reports", () => setReportsState(globalStore.getSlice("reports"))),
      globalStore.subscribe("suppliers", () => setSuppliersState(globalStore.getSlice("suppliers"))),
      globalStore.subscribe("purchases", () => setPurchasesState(globalStore.getSlice("purchases"))),
      globalStore.subscribe("supplierPayments", () => setSupplierPaymentsState(globalStore.getSlice("supplierPayments"))),
      globalStore.subscribe("voice", () => setVoiceState(globalStore.getSlice("voice"))),
    ];
    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, []);

  const inventoryActions = useMemo(
    () => createInventoryActions(globalStore),
    [],
  );
  const salesCustomerActions = useMemo(
    () => createSalesCustomerActions(globalStore, inventoryActions),
    [inventoryActions],
  );
  const supplierPurchaseActions = useMemo(
    () => createSupplierPurchaseActions(globalStore),
    [],
  );
  const voiceActions = useMemo(
    () => createVoiceActions(globalStore),
    [],
  );

  const clearShopCache = useCallback(async () => {
    if (shopId) {
      await shopSqlRepository.clearShop(shopId);
    }
    globalStore.reset();
  }, [shopId]);

  const value = useMemo(
    () => ({
      shopId,
      home: homeState,
      inventory: inventoryState,
      categories: categoriesState,
      alerts: alertsState,
      stockHistory: stockHistoryState,
      pos: posState,
      customers: customersState,
      sales: salesState,
      reports: reportsState,
      suppliers: suppliersState,
      purchases: purchasesState,
      supplierPayments: supplierPaymentsState,
      voice: voiceState,
      clearShopCache,
      ...inventoryActions,
      ...salesCustomerActions,
      ...supplierPurchaseActions,
      ...voiceActions,
    }),
    [
      shopId,
      homeState,
      inventoryState,
      categoriesState,
      alertsState,
      stockHistoryState,
      posState,
      customersState,
      salesState,
      reportsState,
      suppliersState,
      purchasesState,
      supplierPaymentsState,
      voiceState,
      clearShopCache,
      inventoryActions,
      salesCustomerActions,
      supplierPurchaseActions,
      voiceActions,
    ],
  );

  return (
    <ShopDataContext.Provider value={value}>
      {children}
    </ShopDataContext.Provider>
  );
}

export function useShopData() {
  const context = useContext(ShopDataContext);
  if (!context) {
    throw new Error("useShopData must be used within a ShopDataProvider");
  }
  return context;
}
