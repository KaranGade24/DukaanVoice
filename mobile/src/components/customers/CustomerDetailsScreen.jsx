import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../context/AuthContext";
import { useShopData } from "../../context/ShopDataContext";
import theme from "../../constants/theme";
import SaleSummary from "../sales/SaleSummary";
import { printReceipt, shareReceiptPdf } from "../../utils/receipt";
import { showAlert } from "../../utils/dialog";

const money = (value) =>
  `₹${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function CustomerDetailsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const { token } = useAuth();
  const {
    loadCustomerDetails,
    updateCustomer,
    recordCreditPayment,
    loadSaleDetails,
  } = useShopData();
  const [customer, setCustomer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const [payingBill, setPayingBill] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [savingPayment, setSavingPayment] = useState(false);

  const [editVisible, setEditVisible] = useState(false);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [selectedSale, setSelectedSale] = useState(null);
  const [saleLoading, setSaleLoading] = useState(false);

  const load = useCallback(
    async (refresh = false) => {
      if (!token || !id) return;
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError("");
      try {
        const result = await loadCustomerDetails(id, { forceRefresh: refresh });
        setCustomer(result);
      } catch (requestError) {
        setError(requestError.message || t("customers.loadFailed"));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, id, loadCustomerDetails, t],
  );

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const openEdit = () => {
    if (!customer) return;
    setEditName(customer.name || "");
    setEditPhone(customer.phone || "");
    setEditVisible(true);
  };

  const handleSaveEdit = async () => {
    const trimmedName = editName.trim();
    if (!trimmedName) {
      showAlert(t("customers.editCustomer"), t("customers.nameRequired"));
      return;
    }
    setSavingEdit(true);
    try {
      const updated = await updateCustomer(id, {
        name: trimmedName,
        phone: editPhone.trim(),
      });
      setCustomer(updated);
      setEditVisible(false);
    } catch (requestError) {
      showAlert(
        t("customers.editCustomer"),
        requestError.message || t("customers.saveFailed"),
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRecordPayment = async () => {
    const amount = Number(paymentAmount);
    if (
      !payingBill ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > payingBill.balanceDue
    ) {
      showAlert(t("customers.recordPayment"), t("customers.invalidPayment"));
      return;
    }
    setSavingPayment(true);
    try {
      await recordCreditPayment(payingBill.id, amount, id);
      setPayingBill(null);
      setPaymentAmount("");
      await load(true);
      showAlert(t("customers.recordPayment"), t("customers.paymentSaved"));
    } catch (requestError) {
      showAlert(
        t("customers.recordPayment"),
        requestError.message || t("customers.paymentFailed"),
      );
    } finally {
      setSavingPayment(false);
    }
  };

  const openReceipt = async (saleId) => {
    if (!saleId) return;
    setSelectedSale(null);
    setSaleLoading(true);
    try {
      setSelectedSale(await loadSaleDetails(saleId));
    } catch (requestError) {
      showAlert(
        t("salesHistory.loadFailed"),
        requestError.message || t("salesHistory.loadFailed"),
      );
    } finally {
      setSaleLoading(false);
    }
  };

  const handlePrint = async () => {
    try {
      await printReceipt(selectedSale, t);
    } catch (_error) {
      showAlert(t("pos.error"), t("pos.printFailed"));
    }
  };

  const handleShare = async () => {
    try {
      await shareReceiptPdf(selectedSale, t);
    } catch (_error) {
      showAlert(t("pos.error"), t("pos.shareFailed"));
    }
  };

  const hasDue = Number(customer?.outstandingBalance || 0) > 0;
  const unpaidBills = customer?.unpaidBills || [];
  const recentPurchases = customer?.recentPurchases || [];

  return (
    <View className="flex-1 bg-background">
      <View className="w-full max-w-135 flex-1 self-center">
        <View className="flex-row items-center gap-2.5 px-4 pt-2 pb-3">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.back")}
            onPress={() => router.back()}
            className="h-11 w-11 items-center justify-center rounded-full bg-white"
          >
            <MaterialCommunityIcons
              name="arrow-left"
              size={23}
              color={theme.colors.textPrimary}
            />
          </Pressable>
          <View className="min-w-0 flex-1">
            <Text
              numberOfLines={1}
              className="text-lg font-semibold leading-6 text-text-primary"
            >
              {customer?.name || t("customers.title")}
            </Text>
            {customer?.phone ? (
              <Text className="text-xs text-text-secondary">
                {customer.phone}
              </Text>
            ) : null}
          </View>
          {customer ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.edit")}
              onPress={openEdit}
              className="h-11 w-11 items-center justify-center rounded-full bg-white"
            >
              <MaterialCommunityIcons
                name="pencil-outline"
                size={21}
                color={theme.colors.primary}
              />
            </Pressable>
          ) : null}
        </View>

        {loading && !customer ? (
          <ActivityIndicator
            size="large"
            color={theme.colors.primary}
            className="mt-12"
          />
        ) : error && !customer ? (
          <View className="items-center justify-center gap-2.5 p-6">
            <Text className="text-center text-sm text-error">{error}</Text>
            <Pressable
              onPress={() => load()}
              className="rounded-xl bg-surface-mint px-4 py-2.5"
            >
              <Text className="font-bold text-primary">
                {t("common.retry")}
              </Text>
            </Pressable>
          </View>
        ) : customer ? (
          <ScrollView
            contentContainerClassName="gap-4 px-4 pb-10"
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => load(true)}
                tintColor={theme.colors.primary}
              />
            }
          >
            <View className="rounded-2xl border border-border-primary bg-surface-mint p-4">
              <View className="flex-row items-center justify-between">
                <View>
                  <Text className="text-xs font-medium text-text-secondary">
                    {t("customers.outstandingBalance")}
                  </Text>
                  <Text
                    className={
                      hasDue
                        ? "mt-1 text-2xl font-bold text-[#B45309]"
                        : "mt-1 text-2xl font-bold text-primary"
                    }
                  >
                    {money(customer.outstandingBalance)}
                  </Text>
                </View>
                <View className={hasDue ? "badge-warning" : "badge-success"}>
                  <Text
                    className={
                      hasDue
                        ? "text-xs font-semibold text-[#B45309]"
                        : "text-xs font-semibold text-primary"
                    }
                  >
                    {hasDue
                      ? t("salesHistory.creditBill")
                      : t("customers.settled")}
                  </Text>
                </View>
              </View>
            </View>

            <View className="gap-2">
              <Text className="text-base font-semibold text-text-primary">
                {t("customers.unpaidBills")}
              </Text>
              {unpaidBills.length ? (
                unpaidBills.map((bill) => (
                  <View
                    key={bill.id}
                    className="gap-2 rounded-2xl border border-border bg-white p-3.5"
                  >
                    <Pressable
                      onPress={() => openReceipt(bill.id)}
                      className="flex-row items-center justify-between gap-2"
                    >
                      <View className="min-w-0 flex-1">
                        <Text className="text-[15px] font-semibold text-text-primary">
                          {bill.saleNumber}
                        </Text>
                        <Text className="text-xs text-text-secondary">
                          {new Date(bill.createdAt).toLocaleString()} ·{" "}
                          {t("pos.total")}: {money(bill.total)}
                        </Text>
                      </View>
                      <Text className="text-base font-bold text-[#B45309]">
                        {money(bill.balanceDue)}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setPayingBill(bill);
                        setPaymentAmount(String(bill.balanceDue));
                      }}
                      className="min-h-10 self-start rounded-xl bg-warning-bg px-3.5 py-2"
                    >
                      <Text className="text-xs font-bold text-[#B45309]">
                        {t("customers.recordPayment")}
                      </Text>
                    </Pressable>
                  </View>
                ))
              ) : (
                <View className="rounded-2xl border border-border bg-white p-4">
                  <Text className="text-sm text-text-secondary">
                    {t("customers.noUnpaidBills")}
                  </Text>
                </View>
              )}
            </View>

            <View className="gap-2">
              <Text className="text-base font-semibold text-text-primary">
                {t("customers.recentBills")}
              </Text>
              {recentPurchases.length ? (
                recentPurchases.map((sale) => (
                  <Pressable
                    key={sale.id || sale.saleNumber}
                    accessibilityRole="button"
                    onPress={() => openReceipt(sale.id)}
                    className="flex-row items-center justify-between gap-2.5 rounded-2xl border border-border bg-white p-3.5"
                  >
                    <View className="min-w-0 flex-1">
                      <Text className="text-[15px] font-semibold text-text-primary">
                        {sale.saleNumber}
                      </Text>
                      <Text className="mt-0.5 text-xs text-text-secondary">
                        {new Date(sale.createdAt).toLocaleString()} ·{" "}
                        {t(`pos.methods.${sale.paymentMethod || "CASH"}`)}
                      </Text>
                    </View>
                    <View className="items-end">
                      <Text className="text-sm font-bold text-text-primary">
                        {money(sale.total)}
                      </Text>
                      {sale.balanceDue > 0 ? (
                        <Text className="text-[11px] font-semibold text-[#B45309]">
                          {t("salesHistory.balanceDue")}: {money(sale.balanceDue)}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                ))
              ) : (
                <View className="rounded-2xl border border-border bg-white p-4">
                  <Text className="text-sm text-text-secondary">
                    {t("customers.noBills")}
                  </Text>
                </View>
              )}
            </View>
          </ScrollView>
        ) : null}
      </View>

      <Modal
        visible={Boolean(payingBill)}
        transparent
        animationType="fade"
        onRequestClose={() => setPayingBill(null)}
      >
        <KeyboardAvoidingView
          className="flex-1 justify-center bg-black/45 p-6"
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View className="w-full max-w-110 gap-3.5 self-center rounded-[18px] bg-white p-5">
            <Text className="text-lg font-semibold text-text-primary">
              {t("customers.recordPayment")}
            </Text>
            <Text className="text-sm text-text-secondary">
              {payingBill?.saleNumber} · {t("salesHistory.balanceDue")}:{" "}
              {money(payingBill?.balanceDue)}
            </Text>
            <TextInput
              value={paymentAmount}
              onChangeText={setPaymentAmount}
              keyboardType="decimal-pad"
              placeholder={t("customers.paymentAmount")}
              className="min-h-12 rounded-xl border border-border px-3 text-text-primary"
            />
            {payingBill ? (
              <Pressable
                onPress={() => setPaymentAmount(String(payingBill.balanceDue))}
                className="self-start rounded-lg bg-surface-mint px-3 py-1.5"
              >
                <Text className="text-xs font-semibold text-primary">
                  {t("customers.fullAmount")} ({money(payingBill.balanceDue)})
                </Text>
              </Pressable>
            ) : null}
            <View className="flex-row items-center justify-end gap-2.5 pt-1">
              <Pressable
                onPress={() => setPayingBill(null)}
                className="min-h-11 justify-center px-3"
              >
                <Text className="font-semibold text-text-secondary">
                  {t("common.cancel")}
                </Text>
              </Pressable>
              <Pressable
                disabled={savingPayment}
                onPress={handleRecordPayment}
                className={`btn-primary ${savingPayment ? "opacity-50" : ""}`}
              >
                <Text className="font-semibold text-white">
                  {savingPayment
                    ? t("common.loading")
                    : t("customers.recordPayment")}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={editVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setEditVisible(false)}
      >
        <KeyboardAvoidingView
          className="flex-1 justify-center bg-black/45 p-6"
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View className="w-full max-w-110 gap-3.5 self-center rounded-[18px] bg-white p-5">
            <Text className="text-lg font-semibold text-text-primary">
              {t("customers.editCustomer")}
            </Text>
            <TextInput
              value={editName}
              onChangeText={setEditName}
              placeholder={t("customers.customerName")}
              className="min-h-12 rounded-xl border border-border px-3 text-text-primary"
            />
            <TextInput
              value={editPhone}
              onChangeText={setEditPhone}
              placeholder={t("customers.phone")}
              keyboardType="phone-pad"
              className="min-h-12 rounded-xl border border-border px-3 text-text-primary"
            />
            <View className="flex-row items-center justify-end gap-2.5 pt-1">
              <Pressable
                onPress={() => setEditVisible(false)}
                className="min-h-11 justify-center px-3"
              >
                <Text className="font-semibold text-text-secondary">
                  {t("common.cancel")}
                </Text>
              </Pressable>
              <Pressable
                disabled={savingEdit}
                onPress={handleSaveEdit}
                className={`btn-primary ${savingEdit ? "opacity-50" : ""}`}
              >
                <Text className="font-semibold text-white">
                  {savingEdit ? t("customers.saving") : t("common.save")}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={saleLoading || Boolean(selectedSale)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedSale(null)}
      >
        <View className="flex-1 justify-center bg-black/45 p-6">
          <View className="max-h-[85%] w-full max-w-120 self-center rounded-[18px] bg-white p-5">
            {saleLoading ? (
              <ActivityIndicator
                color={theme.colors.primary}
                className="my-6"
              />
            ) : selectedSale ? (
              <ScrollView showsVerticalScrollIndicator={false}>
                <SaleSummary
                  sale={selectedSale}
                  t={t}
                  showStatus
                  showCreditPayments
                />
                <View className="mt-4 flex-row flex-wrap items-center justify-end gap-2.5">
                  <Pressable
                    onPress={() => setSelectedSale(null)}
                    className="min-h-11 justify-center px-3"
                  >
                    <Text className="font-semibold text-text-secondary">
                      {t("common.close")}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={handlePrint}
                    className="min-h-11 justify-center rounded-xl bg-surface-mint px-4 py-2.5"
                  >
                    <Text className="font-bold text-primary">
                      {t("pos.printReceipt")}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={handleShare}
                    className="min-h-11 justify-center rounded-xl bg-primary px-4 py-2.5"
                  >
                    <Text className="font-bold text-white">
                      {t("pos.shareReceipt")}
                    </Text>
                  </Pressable>
                </View>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}
