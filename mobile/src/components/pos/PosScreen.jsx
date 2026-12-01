import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { useShopData } from "../../context/ShopDataContext";
import theme from "../../constants/theme";
import { calculateBillTotals } from "./billCalculations";
import ProductCard from "./ProductCard";
import ProductCatalogHeader from "./ProductCatalogHeader";
import PosBillPanel from "./PosBillPanel";
import PosBottomBar from "./PosBottomBar";
import CustomerPickerModal from "../customers/CustomerPickerModal";
import BarcodeScannerModal from "./BarcodeScannerModal";
import SaleSummary from "../sales/SaleSummary";
import { printReceipt, shareReceiptPdf } from "../../utils/receipt";
import { showAlert } from "../../utils/dialog";
import EmptyState from "../common/EmptyState";

const toMinor = (value) => Math.round(Number(value) * 100);

export default function PosScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { pos, inventory, loadPosCatalog, createSale } = useShopData();

  const [categoryId, setCategoryId] = useState("");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState({});
  const [customer, setCustomer] = useState(null);
  const [customerPickerVisible, setCustomerPickerVisible] = useState(false);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [customReceived, setCustomReceived] = useState(null);
  const [discount, setDiscount] = useState("0");
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [completedSale, setCompletedSale] = useState(null);
  const idempotencyKey = useRef(null);

  const load = useCallback(
    async (refresh = false) => {
      if (refresh) setRefreshing(true);
      try {
        await loadPosCatalog({ forceRefresh: refresh });
      } catch (requestError) {
        showAlert(t("pos.error"), requestError.message || t("pos.loadFailed"));
      } finally {
        setRefreshing(false);
      }
    },
    [loadPosCatalog, t],
  );

  useEffect(() => {
    const timer = setTimeout(() => load(false), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const products = inventory.products || [];
  const categories = inventory.categories || [];
  const frequentProducts = pos.frequentProducts || [];
  const loading = pos.loading;
  const error = pos.error;

  const filteredProducts = useMemo(
    () =>
      products.filter((product) => {
        const matchesCategory =
          !categoryId || product.categoryId === categoryId;
        const searchText =
          `${product.name} ${product.sku} ${product.barcode}`.toLowerCase();
        return (
          matchesCategory && searchText.includes(search.trim().toLowerCase())
        );
      }),
    [products, categoryId, search],
  );

  const lines = useMemo(
    () =>
      Object.values(cart).map((line) => ({
        ...line,
        subtotal:
          Math.round(line.product.sellingPrice * line.quantity * 100) / 100,
      })),
    [cart],
  );
  const subtotal = calculateBillTotals(lines).subtotal;
  const discountNumber = Number(discount);
  const discountValid =
    Number.isFinite(discountNumber) &&
    discountNumber >= 0 &&
    discountNumber <= subtotal;
  const discountValue = discountValid ? discountNumber : 0;
  const total = calculateBillTotals(lines, discountValue).total;
  const received =
    paymentMethod === "UDHAR"
      ? "0"
      : (customReceived ?? total.toFixed(2));
  const receivedNumber = Number(received);
  const receivedValid =
    paymentMethod === "UDHAR"
      ? Number.isFinite(receivedNumber) && toMinor(receivedNumber) === 0
      : Number.isFinite(receivedNumber) && receivedNumber >= total;
  const tenderValid =
    paymentMethod === "UDHAR"
      ? toMinor(receivedNumber) === 0
      : paymentMethod === "CASH" || toMinor(receivedNumber) === toMinor(total);
  const canComplete =
    lines.length > 0 &&
    discountValid &&
    receivedValid &&
    tenderValid &&
    !saving;
  const unitCount = lines.reduce((sum, line) => sum + line.quantity, 0);

  const adjust = useCallback((product, delta) => {
    setCart((current) => {
      const existing = current[product.id];
      const quantity = (existing?.quantity || 0) + delta;
      if (quantity <= 0) {
        const next = { ...current };
        delete next[product.id];
        return next;
      }
      if (quantity > product.quantity) return current;
      return { ...current, [product.id]: { product, quantity } };
    });
  }, []);

  const handleBarcodeScanned = (code) => {
    setScannerVisible(false);
    const normalized = String(code || "").trim().toLowerCase();
    const matched = products.find(
      (product) =>
        (product.barcode && product.barcode.toLowerCase() === normalized) ||
        (product.sku && product.sku.toLowerCase() === normalized),
    );
    if (!matched) {
      showAlert(t("pos.barcodeNotFoundTitle"), t("pos.barcodeNotFoundBody"));
      return;
    }
    if (matched.quantity <= 0) {
      showAlert(t("pos.error"), `${matched.name}: ${t("pos.outOfStock")}`);
      return;
    }
    adjust(matched, 1);
  };

  const selectPaymentMethod = (method) => {
    setPaymentMethod(method);
    setCustomReceived(null);
    if (method === "UDHAR" && !customer) {
      setCustomerPickerVisible(true);
    }
  };

  const completeSale = async () => {
    if (!lines.length) return showAlert(t("pos.error"), t("pos.cartEmpty"));
    if (!discountValid)
      return showAlert(t("pos.error"), t("pos.invalidDiscount"));
    if (!receivedValid || !tenderValid)
      return showAlert(t("pos.error"), t("pos.invalidReceived"));
    if (paymentMethod === "UDHAR" && !customer) {
      showAlert(t("pos.error"), t("pos.selectCustomerForUdhar"));
      setCustomerPickerVisible(true);
      return;
    }

    const payload = {
      items: lines.map((line) => ({
        productId: line.product.id,
        quantity: line.quantity,
      })),
      discount: discountValue,
      amountReceived: receivedNumber,
      paymentMethod,
      ...(customer?.id ? { customerId: customer.id } : {}),
    };
    const fingerprint = JSON.stringify(payload);
    if (idempotencyKey.current?.fingerprint !== fingerprint) {
      idempotencyKey.current = {
        fingerprint,
        key: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      };
    }

    setSaving(true);
    try {
      const sale = await createSale(payload, idempotencyKey.current.key);
      idempotencyKey.current = null;
      setCart({});
      setCustomer(null);
      setPaymentMethod("CASH");
      setDiscount("0");
      setCustomReceived(null);
      setCompletedSale(sale);
    } catch (requestError) {
      showAlert(t("pos.error"), requestError.message || t("pos.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const handlePrint = async () => {
    try {
      await printReceipt(completedSale, t);
    } catch (_error) {
      showAlert(t("pos.error"), t("pos.printFailed"));
    }
  };

  const handleShare = async () => {
    try {
      await shareReceiptPdf(completedSale, t);
    } catch (_error) {
      showAlert(t("pos.error"), t("pos.shareFailed"));
    }
  };

  const renderProduct = useCallback(
    ({ item }) => (
      <ProductCard
        product={item}
        onAdd={(product) => adjust(product, 1)}
        t={t}
      />
    ),
    [adjust, t],
  );

  const header = (
    <ProductCatalogHeader
      search={search}
      onSearchChange={setSearch}
      categories={categories}
      productsCount={products.length}
      categoryId={categoryId}
      onCategoryChange={setCategoryId}
      frequentProducts={frequentProducts}
      onQuickAdd={(product) => adjust(product, 1)}
      onOpenScanner={() => setScannerVisible(true)}
      error={error}
      onRetry={() => load(false)}
      resultCount={filteredProducts.length}
      onBack={() => router.back()}
      t={t}
    />
  );

  const bill = (
    <PosBillPanel
      lines={lines}
      unitCount={unitCount}
      subtotal={subtotal}
      discount={discount}
      discountValid={discountValid}
      total={total}
      paymentMethod={paymentMethod}
      received={received}
      receivedValid={receivedValid}
      receivedNumber={receivedNumber}
      customer={customer}
      onOpenCustomerPicker={() => setCustomerPickerVisible(true)}
      onAdjust={adjust}
      onClear={() => {
        setCart({});
        setCustomer(null);
      }}
      onDiscountChange={setDiscount}
      onPaymentChange={selectPaymentMethod}
      onReceivedChange={(value) => {
        setCustomReceived(value);
      }}
      disabled={saving}
      t={t}
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: "#F6F8FA" }}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 20}
      >
        <View className="w-full max-w-120 flex-1 self-center">
          <FlatList
            className="flex-1"
            data={filteredProducts}
            renderItem={renderProduct}
            keyExtractor={(product) => product.id}
            numColumns={2}
            columnWrapperStyle={{ paddingHorizontal: 12, gap: 10 }}
            contentContainerClassName="pb-8"
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => load(true)}
                tintColor={theme.colors.primary}
              />
            }
            ListHeaderComponent={header}
            ListFooterComponent={bill}
            ListEmptyComponent={
              loading ? (
                <ActivityIndicator
                  color={theme.colors.primary}
                  className="my-6"
                />
              ) : (
                <EmptyState
                  compact
                  icon="package-variant"
                  title={t("pos.noProducts")}
                  body={
                    search.trim() || categoryId
                      ? t("pos.emptyFilteredBody")
                      : t("inventory.emptyBody")
                  }
                  clearLabel={
                    search.trim() || categoryId
                      ? t("common.clearFilters")
                      : undefined
                  }
                  onClear={
                    search.trim() || categoryId
                      ? () => {
                          setSearch("");
                          setCategoryId("");
                        }
                      : undefined
                  }
                  actionLabel={t("inventory.addProduct")}
                  onAction={() => router.push("/products/new")}
                />
              )
            }
          />
          <PosBottomBar
            total={total}
            saving={saving}
            canComplete={canComplete}
            onComplete={completeSale}
            t={t}
          />
        </View>
      </KeyboardAvoidingView>

      <CustomerPickerModal
        visible={customerPickerVisible}
        selectedId={customer?.id || null}
        onSelect={setCustomer}
        onClose={() => setCustomerPickerVisible(false)}
        t={t}
      />

      <BarcodeScannerModal
        visible={scannerVisible}
        onScanned={handleBarcodeScanned}
        onClose={() => setScannerVisible(false)}
        t={t}
      />

      <Modal
        visible={Boolean(completedSale)}
        transparent
        animationType="fade"
        onRequestClose={() => setCompletedSale(null)}
      >
        <View className="flex-1 justify-center bg-black/45 p-5">
          <View className="max-h-[85%] w-full max-w-120 self-center rounded-[20px] bg-white p-5">
            <ScrollView showsVerticalScrollIndicator={false}>
              <View className="mb-3 flex-row items-center gap-2.5">
                <View className="h-10 w-10 items-center justify-center rounded-full bg-surface-mint">
                  <MaterialCommunityIcons
                    name="check-circle"
                    size={24}
                    color={theme.colors.primary}
                  />
                </View>
                <Text className="text-lg font-bold text-primary">
                  {t("pos.saleComplete")}
                </Text>
              </View>
              {completedSale ? (
                <SaleSummary sale={completedSale} t={t} showStatus />
              ) : null}
              <View className="mt-4 flex-row flex-wrap items-center justify-end gap-2">
                <Pressable
                  onPress={handlePrint}
                  className="min-h-11 justify-center rounded-xl bg-surface-mint px-3.5 py-2.5"
                >
                  <Text className="font-bold text-primary">
                    {t("pos.printReceipt")}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleShare}
                  className="min-h-11 justify-center rounded-xl bg-surface-mint px-3.5 py-2.5"
                >
                  <Text className="font-bold text-primary">
                    {t("pos.shareReceipt")}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setCompletedSale(null)}
                  className="min-h-11 justify-center rounded-xl bg-primary px-4 py-2.5"
                >
                  <Text className="font-bold text-white">
                    {t("pos.newSale")}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
