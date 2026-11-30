import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import theme from "../../constants/theme";
import { createCustomer, getCustomers } from "../../services/customerService";
import { showAlert } from "../../utils/dialog";

const money = (value) =>
  `₹${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function CustomerPickerModal({
  visible,
  selectedId,
  onSelect,
  onClose,
  token,
  t,
}) {
  const [search, setSearch] = useState("");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!visible || !token) return;
    setLoading(true);
    setError("");
    try {
      const result = await getCustomers(token, {
        search: search.trim(),
        page: 1,
        limit: 40,
      });
      setItems(result.items || []);
    } catch (requestError) {
      setError(requestError.message || t("pos.customerLoadFailed"));
    } finally {
      setLoading(false);
    }
  }, [visible, token, search, t]);

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [visible, load, search]);

  const handleClose = () => {
    setShowAdd(false);
    onClose();
  };

  const handleAdd = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      showAlert(t("pos.error"), t("customers.nameRequired"));
      return;
    }
    setSaving(true);
    try {
      const created = await createCustomer(token, {
        name: trimmedName,
        phone: phone.trim(),
      });
      setName("");
      setPhone("");
      setShowAdd(false);
      onSelect(created);
      onClose();
    } catch (requestError) {
      showAlert(
        t("pos.error"),
        requestError.message || t("pos.customerSaveFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        className="flex-1 justify-end bg-black/45"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View className="max-h-[85%] w-full max-w-130 self-center rounded-t-[22px] bg-white px-4 pt-4 pb-6">
          <View className="mb-3 flex-row items-center justify-between">
            <Text className="text-lg font-semibold text-text-primary">
              {t("pos.selectCustomer")}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.close")}
              onPress={handleClose}
              className="h-11 w-11 items-center justify-center rounded-full bg-surface-subtle"
            >
              <MaterialCommunityIcons
                name="close"
                size={22}
                color={theme.colors.textPrimary}
              />
            </Pressable>
          </View>

          <View className="mb-2.5 min-h-12 flex-row items-center gap-2 rounded-xl border border-border bg-surface-subtle px-3">
            <MaterialCommunityIcons
              name="magnify"
              size={20}
              color={theme.colors.muted}
            />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={t("pos.searchCustomers")}
              placeholderTextColor={theme.colors.muted}
              className="min-w-0 flex-1 py-2.5 text-sm text-text-primary"
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => setShowAdd((current) => !current)}
              className="min-h-9 flex-row items-center gap-1 rounded-lg bg-surface-tint px-2.5"
            >
              <MaterialCommunityIcons
                name={showAdd ? "close" : "account-plus-outline"}
                size={16}
                color={theme.colors.primary}
              />
              <Text className="text-xs font-semibold text-primary">
                {t("pos.addCustomer")}
              </Text>
            </Pressable>
          </View>

          {showAdd ? (
            <View className="mb-3 gap-2.5 rounded-2xl border border-border-primary bg-surface-mint p-3">
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder={t("pos.customerName")}
                placeholderTextColor={theme.colors.muted}
                className="min-h-11 rounded-xl border border-border bg-white px-3 text-sm text-text-primary"
              />
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder={t("customers.phone")}
                placeholderTextColor={theme.colors.muted}
                keyboardType="phone-pad"
                className="min-h-11 rounded-xl border border-border bg-white px-3 text-sm text-text-primary"
              />
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={handleAdd}
                className={`btn-primary ${saving ? "opacity-50" : ""}`}
              >
                <Text className="font-semibold text-white">
                  {saving ? t("customers.saving") : t("pos.saveCustomer")}
                </Text>
              </Pressable>
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onSelect(null);
              onClose();
            }}
            className={`mb-2 min-h-12 flex-row items-center justify-between rounded-xl border px-3.5 py-2.5 ${
              !selectedId
                ? "border-primary bg-surface-mint"
                : "border-border bg-white"
            }`}
          >
            <View className="flex-row items-center gap-2.5">
              <MaterialCommunityIcons
                name="account-outline"
                size={20}
                color={theme.colors.textSecondary}
              />
              <Text className="text-sm font-semibold text-text-primary">
                {t("pos.walkIn")}
              </Text>
            </View>
            {!selectedId ? (
              <MaterialCommunityIcons
                name="check-circle"
                size={20}
                color={theme.colors.primary}
              />
            ) : null}
          </Pressable>

          {error ? (
            <View className="my-2 rounded-xl bg-error-bg p-3">
              <Text className="text-xs text-error">{error}</Text>
              <Pressable onPress={load} className="pt-1">
                <Text className="text-xs font-bold text-primary">
                  {t("common.retry")}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {loading ? (
            <ActivityIndicator
              color={theme.colors.primary}
              className="my-6"
            />
          ) : (
            <FlatList
              data={items}
              keyExtractor={(item) => item.id}
              keyboardShouldPersistTaps="handled"
              contentContainerClassName="gap-2 pb-2"
              ListEmptyComponent={
                <Text className="py-6 text-center text-sm text-text-secondary">
                  {t("pos.noCustomers")}
                </Text>
              }
              renderItem={({ item }) => {
                const isSelected = selectedId === item.id;
                return (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      onSelect(item);
                      onClose();
                    }}
                    className={`min-h-14 flex-row items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                      isSelected
                        ? "border-primary bg-surface-mint"
                        : "border-border bg-white"
                    }`}
                  >
                    <View className="min-w-0 flex-1 pr-2">
                      <Text
                        numberOfLines={1}
                        className="text-sm font-semibold text-text-primary"
                      >
                        {item.name}
                      </Text>
                      {item.phone ? (
                        <Text className="text-xs text-text-secondary">
                          {item.phone}
                        </Text>
                      ) : null}
                    </View>
                    <View className="items-end">
                      {item.outstandingBalance > 0 ? (
                        <Text className="text-xs font-bold text-[#B45309]">
                          {t("pos.outstanding")}: {money(item.outstandingBalance)}
                        </Text>
                      ) : (
                        <Text className="text-xs text-primary">
                          {t("customers.settled")}
                        </Text>
                      )}
                    </View>
                  </Pressable>
                );
              }}
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
