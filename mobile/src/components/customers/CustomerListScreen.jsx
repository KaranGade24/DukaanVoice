import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  Text,
  TextInput,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../context/AuthContext";
import theme from "../../constants/theme";
import { createCustomer, getCustomers } from "../../services/customerService";
import { showAlert } from "../../utils/dialog";
import EmptyState from "../common/EmptyState";

const money = (value) =>
  `₹${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function CustomerListScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { token } = useAuth();
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({
    totalOutstanding: 0,
    customersWithBalance: 0,
  });
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [addVisible, setAddVisible] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setAppliedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(
    async (refresh = false) => {
      if (!token) return;
      const current = ++requestId.current;
      if (refresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setItems([]);
      }
      setError("");
      try {
        const result = await getCustomers(token, {
          search: appliedSearch,
          filter,
          page: 1,
          limit: 25,
        });
        if (current !== requestId.current) return;
        setItems(result.items || []);
        setSummary(
          result.summary || { totalOutstanding: 0, customersWithBalance: 0 },
        );
        setPagination(result.pagination || null);
      } catch (requestError) {
        if (current === requestId.current) {
          setError(requestError.message || t("customers.loadFailed"));
        }
      } finally {
        if (current === requestId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [token, appliedSearch, filter, t],
  );

  useFocusEffect(
    useCallback(() => {
      load(false);
    }, [load]),
  );

  const handleSearchChange = (text) => {
    setSearch(text);
    setItems([]);
    setLoading(true);
    if (text.trim() === appliedSearch) {
      load(false);
    }
  };

  const handleSelectFilter = (nextFilter) => {
    if (nextFilter === filter) return;
    setFilter(nextFilter);
    setItems([]);
    setLoading(true);
  };

  const handleClearFilters = () => {
    const alreadyClear = !search && !appliedSearch && filter === "all";
    setSearch("");
    setAppliedSearch("");
    setFilter("all");
    setItems([]);
    setLoading(true);
    if (alreadyClear) {
      load(false);
    }
  };

  const hasActiveFilters = Boolean(appliedSearch || filter !== "all");

  const loadMore = async () => {
    if (
      !token ||
      loading ||
      loadingMore ||
      !pagination ||
      pagination.page >= pagination.pages
    )
      return;
    const current = requestId.current;
    setLoadingMore(true);
    try {
      const next = await getCustomers(token, {
        search: appliedSearch,
        filter,
        page: pagination.page + 1,
        limit: pagination.limit || 25,
      });
      if (current !== requestId.current) return;
      setItems((existing) => [...existing, ...(next.items || [])]);
      setPagination(next.pagination || pagination);
    } catch (requestError) {
      setError(requestError.message || t("customers.loadFailed"));
    } finally {
      setLoadingMore(false);
    }
  };

  const handleAddCustomer = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      showAlert(t("customers.addCustomer"), t("customers.nameRequired"));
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
      setAddVisible(false);
      await load(true);
      router.push(`/customers/${created.id}`);
    } catch (requestError) {
      showAlert(
        t("customers.addCustomer"),
        requestError.message || t("customers.saveFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  const renderItem = ({ item }) => {
    const hasDue = Number(item.outstandingBalance || 0) > 0;
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(`/customers/${item.id}`)}
        className="flex-row items-center justify-between gap-3 rounded-2xl border border-border bg-white p-3.5"
      >
        <View className="h-11 w-11 items-center justify-center rounded-full bg-surface-mint">
          <MaterialCommunityIcons
            name="account-outline"
            size={22}
            color={theme.colors.primary}
          />
        </View>
        <View className="min-w-0 flex-1">
          <Text
            numberOfLines={1}
            className="text-[15px] font-semibold text-text-primary"
          >
            {item.name}
          </Text>
          <Text className="mt-0.5 text-xs text-text-secondary">
            {item.phone || t("pos.walkIn")}
          </Text>
        </View>
        <View className="items-end">
          <Text
            className={
              hasDue
                ? "text-base font-bold text-[#B45309]"
                : "text-sm font-semibold text-primary"
            }
          >
            {hasDue ? money(item.outstandingBalance) : t("customers.settled")}
          </Text>
          {hasDue ? (
            <Text className="text-[11px] text-text-secondary">
              {t("customers.outstandingBalance")}
            </Text>
          ) : null}
        </View>
      </Pressable>
    );
  };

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
            <Text className="text-lg font-semibold leading-6 text-text-primary">
              {t("customers.title")}
            </Text>
            <Text className="text-xs text-text-secondary">
              {t("customers.subtitle")}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("customers.addCustomer")}
            onPress={() => setAddVisible(true)}
            className="h-11 w-11 items-center justify-center rounded-full bg-primary"
          >
            <MaterialCommunityIcons name="plus" size={23} color="#FFFFFF" />
          </Pressable>
        </View>

        <View className="mx-4 mb-3 rounded-2xl border border-border-primary bg-surface-mint p-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-1">
              <Text className="text-xs font-medium text-text-secondary">
                {t("customers.totalReceivable")}
              </Text>
              <Text className="mt-1 text-2xl font-bold text-[#B45309]">
                {money(summary.totalOutstanding)}
              </Text>
              <Text className="mt-1 text-xs text-text-secondary">
                {t("customers.customersWithDue", {
                  count: summary.customersWithBalance || 0,
                })}
              </Text>
            </View>
            <View className="h-12 w-12 items-center justify-center rounded-full bg-warning-bg">
              <MaterialCommunityIcons
                name="book-account-outline"
                size={25}
                color="#B45309"
              />
            </View>
          </View>
        </View>

        <View className="mx-4 mb-2.5 min-h-12 flex-row items-center gap-2 rounded-xl border border-border bg-white px-3">
          <MaterialCommunityIcons
            name="magnify"
            size={20}
            color={theme.colors.muted}
          />
          <TextInput
            value={search}
            onChangeText={handleSearchChange}
            placeholder={t("customers.searchPlaceholder")}
            placeholderTextColor={theme.colors.muted}
            className="min-w-0 flex-1 py-2.5 text-sm text-text-primary"
          />
          {search ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => handleSearchChange("")}
              className="p-1"
            >
              <MaterialCommunityIcons
                name="close-circle"
                size={19}
                color={theme.colors.muted}
              />
            </Pressable>
          ) : null}
        </View>

        <View className="mb-2.5 flex-row gap-2 px-4">
          {[
            ["all", t("customers.filterAll")],
            ["withBalance", t("customers.filterWithBalance")],
          ].map(([key, label]) => {
            const selected = filter === key;
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => handleSelectFilter(key)}
                className={
                  selected
                    ? "min-h-10 justify-center rounded-full bg-primary px-4 py-2"
                    : "min-h-10 justify-center rounded-full border border-border bg-white px-4 py-2"
                }
              >
                <Text
                  className={
                    selected
                      ? "text-xs font-semibold text-white"
                      : "text-xs font-semibold text-text-secondary"
                  }
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {error && !items.length ? (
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
        ) : null}

        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerClassName={
            items.length
              ? "gap-2.5 px-4 pb-12"
              : "flex-grow justify-center gap-2.5 px-4 pb-12"
          }
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => load(true)}
              tintColor={theme.colors.primary}
            />
          }
          onEndReached={loadMore}
          onEndReachedThreshold={0.35}
          ListEmptyComponent={
            loading || search.trim() !== appliedSearch ? (
              <ActivityIndicator
                size="large"
                color={theme.colors.primary}
                className="my-8"
              />
            ) : (
              <EmptyState
                icon="account-group-outline"
                title={
                  hasActiveFilters
                    ? t("customers.emptyFilteredTitle")
                    : t("customers.emptyTitle")
                }
                body={
                  filter === "withBalance" && !appliedSearch
                    ? t("customers.emptyDueBody")
                    : hasActiveFilters
                      ? t("customers.emptyFilteredBody")
                      : t("customers.emptyBody")
                }
                clearLabel={
                  hasActiveFilters ? t("common.clearFilters") : undefined
                }
                onClear={hasActiveFilters ? handleClearFilters : undefined}
                actionLabel={t("customers.addCustomer")}
                onAction={() => setAddVisible(true)}
              />
            )
          }
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator
                className="py-4"
                color={theme.colors.primary}
              />
            ) : (
              <View className="h-6" />
            )
          }
        />
      </View>

      <Modal
        visible={addVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAddVisible(false)}
      >
        <KeyboardAvoidingView
          className="flex-1 justify-center bg-black/45 p-6"
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View className="w-full max-w-110 gap-3.5 self-center rounded-[18px] bg-white p-5">
            <Text className="text-lg font-semibold text-text-primary">
              {t("customers.addCustomer")}
            </Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={t("customers.customerName")}
              placeholderTextColor={theme.colors.muted}
              className="min-h-12 rounded-xl border border-border px-3 text-text-primary"
            />
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder={t("customers.phone")}
              placeholderTextColor={theme.colors.muted}
              keyboardType="phone-pad"
              className="min-h-12 rounded-xl border border-border px-3 text-text-primary"
            />
            <View className="flex-row items-center justify-end gap-2.5 pt-1">
              <Pressable
                onPress={() => setAddVisible(false)}
                className="min-h-11 justify-center px-3"
              >
                <Text className="font-semibold text-text-secondary">
                  {t("common.cancel")}
                </Text>
              </Pressable>
              <Pressable
                disabled={saving}
                onPress={handleAddCustomer}
                className={`btn-primary ${saving ? "opacity-50" : ""}`}
              >
                <Text className="font-semibold text-white">
                  {saving ? t("customers.saving") : t("customers.saveCustomer")}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
