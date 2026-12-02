import { useCallback, useEffect, useRef, useState } from "react";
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
  TextInput,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import {
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
  useSegments,
} from "expo-router";
import { useTranslation } from "react-i18next";
import { clsx } from "clsx";
import { useAuth } from "../../context/AuthContext";
import { useShopData } from "../../context/ShopDataContext";
import { showValidationAlert } from "../../utils/validationAlert";
import { confirmDialog } from "../../utils/dialog";
import theme from "../../constants/theme";
import KeyboardAwareScroll from "../../components/keyboard/KeyboardAwareScroll";
import EmptyState from "../../components/common/EmptyState";

const units = [
  "piece",
  "kg",
  "gram",
  "litre",
  "millilitre",
  "packet",
  "box",
  "dozen",
  "meter",
];
const inputValue = (value) => (value == null ? "" : String(value));
const MAX_PRODUCT_VALUE = 1_000_000_000;
const hasPrecision = (value, places) => {
  const fraction = String(value).split(".")[1] || "";
  return fraction.length <= places;
};

function Page({ title, children }) {
  const router = useRouter();

  return (
    <View className="flex-1 bg-background">
      <View className="min-h-14 flex-row items-center gap-2.5 border-b border-border bg-white px-4">
        <Pressable
          onPress={() => router.back()}
          className="h-11 w-11 items-center justify-center"
        >
          <MaterialCommunityIcons
            name="arrow-left"
            size={22}
            color={theme.colors.textPrimary}
          />
        </Pressable>
        <Text className="text-lg font-semibold leading-6 text-text-primary">
          {title}
        </Text>
      </View>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 40}
      >
        {children}
      </KeyboardAvoidingView>
    </View>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = "default",
  multiline = false,
}) {
  return (
    <View className="gap-1.5">
      <Text className="text-xs leading-4.25 font-semibold text-text-primary">
        {label}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.muted}
        keyboardType={keyboardType}
        multiline={multiline}
        className={clsx(
          "min-h-12 rounded-[10px] border border-border bg-white px-3 text-[15px] text-text-primary",
          multiline && "min-h-20.5 pt-3",
        )}
        style={multiline ? { textAlignVertical: "top" } : undefined}
      />
    </View>
  );
}

function Button({
  label,
  onPress,
  disabled = false,
  secondary = false,
  danger = false,
}) {
  const containerTone = danger
    ? secondary
      ? "border border-error bg-white"
      : "bg-error"
    : secondary
      ? "border border-primary bg-white"
      : "bg-primary";
  const textTone = danger
    ? secondary
      ? "text-error"
      : "text-white"
    : secondary
      ? "text-primary"
      : "text-white";

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      className={clsx(
        "mt-1 min-h-12.5 items-center justify-center rounded-[11px] px-3.5",
        containerTone,
        disabled && "opacity-[0.55]",
      )}
    >
      <Text className={clsx("text-[15px] font-bold", textTone)}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ProductFormScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { token } = useAuth();
  const {
    loadCategories,
    loadProductDetails,
    createCategory,
    createProduct,
    updateProduct,
  } = useShopData();
  const { id } = useLocalSearchParams();
  const [categories, setCategories] = useState([]);
  const [categoryModal, setCategoryModal] = useState(false);
  const [categorySearch, setCategorySearch] = useState("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [customUnit, setCustomUnit] = useState("");
  const [values, setValues] = useState({
    name: "",
    categoryId: "",
    sku: "",
    barcode: "",
    sellingPrice: "",
    purchasePrice: "",
    openingStock: "",
    minimumStock: "5",
    unit: "piece",
    description: "",
    imageUrl: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key, value) =>
    setValues((current) => ({ ...current, [key]: value }));
  const load = useCallback(async () => {
    try {
      const groups = await loadCategories({ includeInactive: false });
      setCategories(groups);
    } catch (e) {
      showValidationAlert(e, t("validation.alertTitle"));
      setError(e.message);
    }
  }, [loadCategories, t]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  useEffect(() => {
    if (!id || !token) return;
    loadProductDetails(id)
      .then((p) => {
        if (!p) return;
        setValues({
          name: p.name,
          categoryId: p.categoryId || "",
          sku: p.sku || "",
          barcode: p.barcode || "",
          sellingPrice: inputValue(p.sellingPrice),
          purchasePrice: inputValue(p.purchasePrice),
          openingStock: inputValue(p.quantity),
          minimumStock: inputValue(p.minimumStock),
          unit: units.includes(p.unit) ? p.unit : "piece",
          description: p.description || "",
          imageUrl: p.imageUrl || "",
        });
        if (!units.includes(p.unit)) setCustomUnit(p.unit);
      })
      .catch((e) => setError(e.message));
  }, [id, token, loadProductDetails]);
  const createCategoryInline = async () => {
    if (!newCategoryName.trim()) {
      setError(t("inventory.categoryRequired"));
      return;
    }
    try {
      const created = await createCategory({
        name: newCategoryName.trim(),
      });
      await load();
      set("categoryId", created.id);
      setCategoryModal(false);
      setNewCategoryName("");
      setError("");
    } catch (e) {
      showValidationAlert(e, t("validation.alertTitle"));
      setError(e.message);
    }
  };
  const save = async () => {
    const sellingPrice = Number(values.sellingPrice);
    const openingStock = Number(values.openingStock);
    const purchasePrice =
      values.purchasePrice === "" ? undefined : Number(values.purchasePrice);
    const minimumStock = Number(values.minimumStock || 0);
    if (
      !values.name.trim() ||
      !values.categoryId ||
      values.sellingPrice === "" ||
      values.openingStock === "" ||
      !values.unit
    ) {
      setError(t("inventory.requiredFields"));
      return;
    }
    if (
      [sellingPrice, purchasePrice].some(
        (value) =>
          value !== undefined &&
          (value > MAX_PRODUCT_VALUE || !hasPrecision(value, 2)),
      ) ||
      [openingStock, minimumStock].some(
        (value) => value > MAX_PRODUCT_VALUE || !hasPrecision(value, 6),
      )
    ) {
      setError(t("inventory.invalidPrecision"));
      return;
    }
    if (
      ![
        sellingPrice,
        openingStock,
        minimumStock,
        ...(purchasePrice === undefined ? [] : [purchasePrice]),
      ].every(Number.isFinite) ||
      [sellingPrice, openingStock, minimumStock, purchasePrice].some(
        (v) => v !== undefined && v < 0,
      )
    ) {
      setError(t("inventory.invalidNumbers"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const payload = {
        name: values.name.trim(),
        categoryId: values.categoryId,
        sku: values.sku.trim(),
        barcode: values.barcode.trim(),
        sellingPrice,
        purchasePrice,
        minimumStock,
        unit: customUnit.trim() || values.unit,
        description: values.description.trim(),
        imageUrl: values.imageUrl.trim(),
      };
      if (id) {
        if (Number(values.openingStock) !== Number(values.openingStock))
          throw new Error(t("inventory.invalidNumbers"));
        await updateProduct(id, payload);
      } else await createProduct({ ...payload, openingStock });
      router.back();
    } catch (e) {
      showValidationAlert(e, t("validation.alertTitle"));
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page title={t(id ? "inventory.editProduct" : "inventory.addProduct")}>
      <KeyboardAwareScroll
        className="flex-1"
        enableOnAndroid
        enableAutomaticScroll
        extraScrollHeight={16}
        contentContainerClassName="gap-3 p-4 pb-12"
        keyboardShouldPersistTaps="handled"
      >
        <Field
          label={t("inventory.productName")}
          value={values.name}
          onChangeText={(v) => set("name", v)}
        />
        <Text className="text-xs leading-4.25 font-semibold text-text-primary">
          {t("inventory.category")}
        </Text>
        <Pressable
          className="min-h-12 flex-row items-center justify-between rounded-[10px] border border-border bg-white px-3"
          onPress={() => setCategoryModal(true)}
        >
          <Text
            className={
              values.categoryId
                ? "text-sm leading-5 text-text-primary"
                : "text-sm leading-5 text-muted"
            }
          >
            {categories.find((c) => c.id === values.categoryId)?.name ||
              t("inventory.selectCategory")}
          </Text>
          <MaterialCommunityIcons
            name="chevron-down"
            size={20}
            color={theme.colors.textSecondary}
          />
        </Pressable>
        <View className="flex-row gap-2.5">
          <View className="flex-1">
            <Field
              label={t("inventory.sellingPrice")}
              value={values.sellingPrice}
              onChangeText={(v) => set("sellingPrice", v)}
              keyboardType="decimal-pad"
              placeholder="₹0.00"
            />
          </View>
          <View className="flex-1">
            <Field
              label={t("inventory.purchasePrice")}
              value={values.purchasePrice}
              onChangeText={(v) => set("purchasePrice", v)}
              keyboardType="decimal-pad"
              placeholder="₹0.00"
            />
          </View>
        </View>
        <View className="flex-row gap-2.5">
          <View className="flex-1">
            <Field
              label={t(
                id ? "inventory.currentStock" : "inventory.openingStock",
              )}
              value={values.openingStock}
              onChangeText={(v) => set("openingStock", v)}
              keyboardType="decimal-pad"
              placeholder="0"
            />
          </View>
          <View className="flex-1">
            <Field
              label={t("inventory.minimumStock")}
              value={values.minimumStock}
              onChangeText={(v) => set("minimumStock", v)}
              keyboardType="decimal-pad"
              placeholder="5"
            />
          </View>
        </View>
        <Text className="text-xs leading-4.25 font-semibold text-text-primary">
          {t("inventory.unit")}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-[7px] py-[3px]"
        >
          {units.map((unit) => (
            <Pressable
              key={unit}
              onPress={() => {
                set("unit", unit);
                setCustomUnit("");
              }}
              className={clsx(
                "min-h-8.5 justify-center rounded-lg px-2.75",
                values.unit === unit && !customUnit
                  ? "bg-primary"
                  : "bg-surface-subtle",
              )}
            >
              <Text
                className={clsx(
                  "text-xs font-semibold",
                  values.unit === unit && !customUnit
                    ? "text-white"
                    : "text-text-secondary",
                )}
              >
                {t(`inventory.units.${unit}`)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <Field
          label={t("inventory.customUnit")}
          value={customUnit}
          onChangeText={setCustomUnit}
          placeholder={t("inventory.customUnitPlaceholder")}
        />
        <Field
          label={t("inventory.sku")}
          value={values.sku}
          onChangeText={(v) => set("sku", v)}
        />
        <Field
          label={t("inventory.barcode")}
          value={values.barcode}
          onChangeText={(v) => set("barcode", v)}
        />
        <Field
          label={t("inventory.description")}
          value={values.description}
          onChangeText={(v) => set("description", v)}
          multiline
        />
        <Field
          label={t("inventory.imageUrl")}
          value={values.imageUrl}
          onChangeText={(v) => set("imageUrl", v)}
        />
        {error ? (
          <Text className="text-xs leading-4.25 text-error">{error}</Text>
        ) : null}
        <Button
          label={busy ? t("common.loading") : t("inventory.saveProduct")}
          onPress={save}
          disabled={busy}
        />
      </KeyboardAwareScroll>
      <Modal
        visible={categoryModal}
        animationType="slide"
        transparent
        onRequestClose={() => setCategoryModal(false)}
      >
        <KeyboardAvoidingView
          className="flex-1 justify-end"
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 20}
        >
          <View className="flex-1 justify-end bg-black/40">
            <View className="min-h-[40%] max-h-[75%] gap-2.5 rounded-t-sheet bg-white p-4.5">
              <Text className="text-lg font-semibold leading-6 text-text-primary">
                {t("inventory.category")}
              </Text>
              <TextInput
                value={categorySearch}
                onChangeText={setCategorySearch}
                placeholder={t("inventory.searchCategories")}
                className="min-h-12 rounded-[10px] border border-border bg-white px-3 text-[15px] text-text-primary"
              />
              <View className="flex-row items-center gap-2">
                <TextInput
                  value={newCategoryName}
                  onChangeText={setNewCategoryName}
                  placeholder={t("inventory.categoryName")}
                  className="min-h-12 flex-1 rounded-[10px] border border-border bg-white px-3 text-[15px] text-text-primary"
                />
                <Pressable
                  onPress={createCategoryInline}
                  className="h-12 w-12 items-center justify-center rounded-[10px] bg-primary"
                >
                  <MaterialCommunityIcons name="plus" size={23} color="#fff" />
                </Pressable>
              </View>
              <FlatList
                data={categories.filter((c) =>
                  c.name.toLowerCase().includes(categorySearch.toLowerCase()),
                )}
                keyExtractor={(c) => c.id}
                renderItem={({ item }) => (
                  <Pressable
                    className="min-h-12.5 flex-row items-center justify-between border-b border-border"
                    onPress={() => {
                      set("categoryId", item.id);
                      setCategoryModal(false);
                    }}
                  >
                    <Text className="text-sm leading-5 text-text-primary">
                      {item.name}
                    </Text>
                    <Text className="mt-0.75 text-xs leading-4.25 text-text-secondary">
                      {item.productCount}
                    </Text>
                  </Pressable>
                )}
              />
              <Button
                label={t("common.back")}
                secondary
                onPress={() => setCategoryModal(false)}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Page>
  );
}

export function CategoryListScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { token } = useAuth();
  const { loadCategories, deleteCategory, updateCategory } = useShopData();
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setAppliedSearch(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(
    async (refresh = false) => {
      if (!token) return;
      const current = ++requestId.current;
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError("");
      try {
        const result = await loadCategories({
          search: appliedSearch,
          includeInactive: true,
          forceRefresh: refresh,
        });
        if (current === requestId.current) setItems(result || []);
      } catch (e) {
        if (current === requestId.current) {
          showValidationAlert(e, t("validation.alertTitle"));
          setError(e.message);
        }
      } finally {
        if (current === requestId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [token, appliedSearch, loadCategories, t],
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

  const handleClearSearch = () => {
    const alreadyClear = !search && !appliedSearch;
    setSearch("");
    setAppliedSearch("");
    setItems([]);
    setLoading(true);
    if (alreadyClear) {
      load(false);
    }
  };

  const remove = (item) =>
    confirmDialog({
      title: t("inventory.deleteCategory"),
      message: t("inventory.deleteCategoryConfirm", { name: item.name }),
      confirmText: t("inventory.delete"),
      cancelText: t("common.back"),
      destructive: true,
      onConfirm: async () => {
        try {
          await deleteCategory(item.id);
          await load(false);
        } catch (e) {
          showValidationAlert(e, t("validation.alertTitle"));
          setError(e.message);
        }
      },
    });
  const deactivate = async (item) => {
    try {
      await updateCategory(item.id, { isActive: !item.isActive });
      await load(false);
    } catch (e) {
      showValidationAlert(e, t("validation.alertTitle"));
      setError(e.message);
    }
  };
  return (
    <Page title={t("inventory.categories")}>
      <View className="gap-3 p-4 pb-3">
        <View className="min-h-12 flex-row items-center gap-2 rounded-[10px] border border-border bg-white px-3">
          <MaterialCommunityIcons
            name="magnify"
            size={20}
            color={theme.colors.muted}
          />
          <TextInput
            value={search}
            onChangeText={handleSearchChange}
            placeholder={t("inventory.searchCategories")}
            placeholderTextColor={theme.colors.muted}
            className="min-w-0 flex-1 py-2 text-[15px] text-text-primary"
          />
          {search ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("pos.clearSearch")}
              onPress={handleClearSearch}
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
        <Button
          label={`＋ ${t("inventory.addCategory")}`}
          onPress={() => router.push("/categories/new")}
        />
        {error ? (
          <Text className="text-xs leading-4.25 text-error">{error}</Text>
        ) : null}
      </View>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerClassName="gap-[9px] p-4 pb-12"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(true)}
            tintColor={theme.colors.primary}
          />
        }
        renderItem={({ item }) => (
          <View className="min-h-bottom-nav flex-row items-center gap-0.75 rounded-xl border border-border bg-white p-3">
            <Pressable
              className="flex-1"
              onPress={() =>
                router.push({
                  pathname: "/(app)/(tabs)/inventory",
                  params: { categoryId: item.id },
                })
              }
            >
              <Text className="text-sm leading-5 text-text-primary">
                {item.name}
              </Text>
              <Text className="mt-0.75 text-xs leading-4.25 text-text-secondary">
                {t("inventory.productCount", { count: item.productCount })}
                {!item.isActive ? ` · ${t("inventory.inactive")}` : ""}
              </Text>
            </Pressable>
            <Pressable
              className="h-11 w-10.5 items-center justify-center"
              onPress={() =>
                router.push({
                  pathname: "/categories/[id]",
                  params: { id: item.id },
                })
              }
            >
              <MaterialCommunityIcons
                name="pencil-outline"
                size={20}
                color={theme.colors.primary}
              />
            </Pressable>
            <Pressable
              className="h-11 w-10.5 items-center justify-center"
              onPress={() => deactivate(item)}
            >
              <MaterialCommunityIcons
                name={item.isActive ? "eye-off-outline" : "eye-outline"}
                size={20}
                color={theme.colors.textSecondary}
              />
            </Pressable>
            <Pressable
              className="h-11 w-10.5 items-center justify-center"
              onPress={() => remove(item)}
            >
              <MaterialCommunityIcons
                name="delete-outline"
                size={20}
                color={theme.colors.error}
              />
            </Pressable>
          </View>
        )}
        ListEmptyComponent={
          loading || search.trim() !== appliedSearch ? (
            <View className="items-center justify-center py-12">
              <ActivityIndicator size="large" color={theme.colors.primary} />
            </View>
          ) : (
            <EmptyState
              icon="shape-outline"
              title={
                appliedSearch
                  ? t("inventory.noCategoriesFiltered")
                  : t("inventory.noCategories")
              }
              clearLabel={appliedSearch ? t("common.clearFilters") : undefined}
              onClear={appliedSearch ? handleClearSearch : undefined}
              actionLabel={t("inventory.addCategory")}
              onAction={() => router.push("/categories/new")}
            />
          )
        }
        ListFooterComponent={<View className="h-6" />}
      />
    </Page>
  );
}

export function CategoryFormScreen() {
  const { id } = useLocalSearchParams();
  const { t } = useTranslation();
  const router = useRouter();
  const { token } = useAuth();
  const { loadCategories, createCategory, updateCategory } = useShopData();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("");
  const [image, setImage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (id && token)
      loadCategories({ includeInactive: true })
        .then((items) => {
          const item = (items || []).find((c) => c.id === id);
          if (item) {
            setName(item.name);
            setDescription(item.description || "");
            setIcon(item.icon || "");
            setImage(item.image || "");
          }
        })
        .catch((e) => setError(e.message));
  }, [id, token, loadCategories]);
  const save = async () => {
    if (!name.trim()) {
      setError(t("inventory.categoryRequired"));
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        icon: icon.trim(),
        image: image.trim(),
      };
      if (id) await updateCategory(id, payload);
      else await createCategory(payload);
      router.back();
    } catch (e) {
      showValidationAlert(e, t("validation.alertTitle"));
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page title={t(id ? "inventory.editCategory" : "inventory.addCategory")}>
      <KeyboardAwareScroll
        className="flex-1"
        enableOnAndroid
        enableAutomaticScroll
        extraScrollHeight={16}
        contentContainerClassName="gap-3 p-4 pb-12"
        keyboardShouldPersistTaps="handled"
      >
        <Field
          label={t("inventory.categoryName")}
          value={name}
          onChangeText={setName}
        />
        <Field
          label={t("inventory.description")}
          value={description}
          onChangeText={setDescription}
          multiline
        />
        <Field
          label={t("inventory.categoryIcon")}
          value={icon}
          onChangeText={setIcon}
        />
        <Field
          label={t("inventory.categoryImage")}
          value={image}
          onChangeText={setImage}
        />
        {error ? (
          <Text className="text-xs leading-4.25 text-error">{error}</Text>
        ) : null}
        <Button
          label={busy ? t("common.loading") : t("inventory.saveCategory")}
          onPress={save}
          disabled={busy}
        />
      </KeyboardAwareScroll>
    </Page>
  );
}

export function StockOperationScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const segments = useSegments();
  const { token } = useAuth();
  const {
    queryInventoryProducts,
    loadProductDetails,
    stockIn,
    stockOut,
    adjustStock,
  } = useShopData();
  const params = useLocalSearchParams();
  const operation = String(
    params.type || segments[segments.length - 1] || "in",
  );
  const id = params.productId ? String(params.productId) : "";
  const [products, setProducts] = useState([]);
  const [selected, setSelected] = useState(null);
  const [picker, setPicker] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [reference, setReference] = useState("");
  const [cost, setCost] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!token) return;
    try {
      const data = await queryInventoryProducts({ limit: 100 });
      const items = data?.products || [];
      setProducts(items);
      if (id) {
        const match =
          items.find((item) => item.id === id) ||
          (await loadProductDetails(id));
        setSelected(match || null);
      }
    } catch (e) {
      showValidationAlert(e, t("validation.alertTitle"));
      setError(e.message);
    }
  }, [token, id, queryInventoryProducts, loadProductDetails, t]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  const titles = { in: "stockIn", out: "stockOut", adjust: "adjust" };
  const save = async () => {
    const qty = Number(quantity);
    if (
      !selected ||
      !Number.isFinite(qty) ||
      qty < 0 ||
      (operation !== "adjust" && qty <= 0) ||
      ((operation === "adjust" || operation === "out") && !reason.trim()) ||
      (cost && (!Number.isFinite(Number(cost)) || Number(cost) < 0))
    ) {
      setError(
        t(
          operation === "adjust"
            ? "inventory.reasonRequired"
            : "inventory.stockFieldsRequired",
        ),
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      const payload = {
        productId: selected.id,
        ...(operation === "adjust"
          ? { correctedQuantity: qty }
          : { quantity: qty }),
        reason: reason.trim(),
        notes: notes.trim(),
        reference: reference.trim(),
        ...(cost ? { purchaseCost: Number(cost) } : {}),
      };
      if (operation === "in") await stockIn(payload);
      else if (operation === "out") await stockOut(payload);
      else await adjustStock(payload);
      router.back();
    } catch (e) {
      showValidationAlert(e, t("validation.alertTitle"));
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page title={t(`inventory.${titles[operation]}`)}>
      <KeyboardAwareScroll
        className="flex-1"
        enableOnAndroid
        enableAutomaticScroll
        extraScrollHeight={16}
        contentContainerClassName="gap-3 p-4 pb-12"
        keyboardShouldPersistTaps="handled"
      >
        <Text className="text-xs leading-4.25 font-semibold text-text-primary">
          {t("inventory.product")}
        </Text>
        <Pressable
          className="min-h-12 flex-row items-center justify-between rounded-[10px] border border-border bg-white px-3"
          onPress={() => setPicker(true)}
        >
          <Text
            className={
              selected
                ? "text-sm leading-5 text-text-primary"
                : "text-sm leading-5 text-muted"
            }
          >
            {selected
              ? `${selected.name} · ${selected.quantity} ${selected.unit}`
              : t("inventory.selectProduct")}
          </Text>
          <MaterialCommunityIcons
            name="chevron-down"
            size={20}
            color={theme.colors.textSecondary}
          />
        </Pressable>
        {operation === "adjust" && selected ? (
          <Text className="mt-0.75 text-xs leading-4.25 text-text-secondary">
            {t("inventory.currentStock")}: {selected.quantity} {selected.unit} ·{" "}
            {t("inventory.difference")}:{" "}
            {Number(quantity || 0) - selected.quantity}
          </Text>
        ) : null}
        <Field
          label={t(
            operation === "adjust"
              ? "inventory.correctedQuantity"
              : "inventory.quantity",
          )}
          value={quantity}
          onChangeText={setQuantity}
          keyboardType="decimal-pad"
          placeholder="0"
        />
        {operation === "out" ? (
          <View className="flex-row flex-wrap gap-2">
            {["damaged", "expired", "manual"].map((item) => (
              <Pressable
                key={item}
                onPress={() => setReason(item)}
                className={clsx(
                  "min-h-8.5 justify-center rounded-lg px-2.75",
                  reason === item ? "bg-primary" : "bg-surface-subtle",
                )}
              >
                <Text
                  className={clsx(
                    "text-xs font-semibold",
                    reason === item ? "text-white" : "text-text-secondary",
                  )}
                >
                  {t(`inventory.reasons.${item}`)}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {operation === "adjust" ? (
          <Field
            label={t("inventory.reasonRequired")}
            value={reason}
            onChangeText={setReason}
          />
        ) : null}
        {operation === "in" ? (
          <Field
            label={t("inventory.purchaseCost")}
            value={cost}
            onChangeText={setCost}
            keyboardType="decimal-pad"
          />
        ) : null}
        <Field
          label={t("inventory.reference")}
          value={reference}
          onChangeText={setReference}
        />
        <Field
          label={t("inventory.notes")}
          value={notes}
          onChangeText={setNotes}
          multiline
        />
        {error ? (
          <Text className="text-xs leading-4.25 text-error">{error}</Text>
        ) : null}
        <Button
          label={busy ? t("common.loading") : t("inventory.confirm")}
          onPress={save}
          disabled={busy}
        />
      </KeyboardAwareScroll>
      <Modal
        visible={picker}
        transparent
        animationType="slide"
        onRequestClose={() => setPicker(false)}
      >
        <View className="flex-1 justify-end bg-black/40">
          <View className="min-h-[40%] max-h-[75%] gap-2.5 rounded-t-sheet bg-white p-4.5">
            <Text className="text-lg font-semibold leading-6 text-text-primary">
              {t("inventory.selectProduct")}
            </Text>
            <FlatList
              data={products}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <Pressable
                  className="min-h-12.5 flex-row items-center justify-between border-b border-border"
                  onPress={() => {
                    setSelected(item);
                    setPicker(false);
                  }}
                >
                  <Text className="text-sm leading-5 text-text-primary">
                    {item.name}
                  </Text>
                  <Text className="mt-0.75 text-xs leading-4.25 text-text-secondary">
                    {item.quantity} {item.unit}
                  </Text>
                </Pressable>
              )}
            />
          </View>
        </View>
      </Modal>
    </Page>
  );
}

export function ProductDetailsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { token } = useAuth();
  const { loadProductDetails, archiveProduct } = useShopData();
  const { id } = useLocalSearchParams();
  const [item, setItem] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!token || !id) return;
    try {
      setItem(await loadProductDetails(String(id)));
    } catch (e) {
      showValidationAlert(e, t("validation.alertTitle"));
      setError(e.message);
    }
  }, [token, id, loadProductDetails, t]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  const archive = () =>
    confirmDialog({
      title: t("inventory.archiveProduct"),
      message: t("inventory.archiveConfirm"),
      confirmText: t("inventory.archive"),
      cancelText: t("common.back"),
      destructive: true,
      onConfirm: async () => {
        try {
          await archiveProduct(String(id));
          router.back();
        } catch (e) {
          showValidationAlert(e, t("validation.alertTitle"));
          setError(e.message);
        }
      },
    });
  return (
    <Page title={t("inventory.productDetails")}>
      {!item ? (
        <View className="flex-1 items-center justify-center">
          {error ? (
            <Text className="text-xs leading-4.25 text-error">{error}</Text>
          ) : (
            <ActivityIndicator color={theme.colors.primary} />
          )}
        </View>
      ) : (
        <ScrollView contentContainerClassName="gap-3 p-4 pb-12">
          <View className="h-19 w-19 self-center items-center justify-center rounded-sheet bg-surface-tint">
            <MaterialCommunityIcons
              name="package-variant-closed"
              size={40}
              color={theme.colors.primary}
            />
          </View>
          <Text className="text-center text-2xl font-bold leading-8 text-text-primary">
            {item.name}
          </Text>
          <Text className="mt-0.75 text-xs leading-4.25 text-text-secondary">
            {item.sku || item.barcode || t("inventory.noSku")} ·{" "}
            {item.categoryName}
          </Text>
          <View className="flex-row flex-wrap rounded-card border border-border bg-white p-2">
            <Detail
              label={t("inventory.currentStock")}
              value={`${item.quantity} ${item.unit}`}
            />
            <Detail
              label={t("inventory.sellingPrice")}
              value={`₹${item.sellingPrice}`}
            />
            <Detail
              label={t("inventory.purchasePrice")}
              value={item.purchasePrice != null ? `₹${item.purchasePrice}` : "—"}
            />
            <Detail
              label={t("inventory.minimumStock")}
              value={item.minimumStock}
            />
            <Detail
              label={t("inventory.statusLabel")}
              value={t(`inventory.status.${item.stockStatus}`)}
            />
          </View>
          {item.description ? (
            <Text className="text-sm leading-5 text-text-primary">
              {item.description}
            </Text>
          ) : null}
          <Button
            label={t("inventory.editProduct")}
            onPress={() =>
              router.push({ pathname: "/products/[id]/edit", params: { id } })
            }
          />
          <Button
            secondary
            label={t("inventory.stockIn")}
            onPress={() =>
              router.push({ pathname: "/stock/in", params: { productId: id } })
            }
          />
          <Button
            secondary
            label={t("inventory.history")}
            onPress={() =>
              router.push({
                pathname: "/stock/history",
                params: { productId: id },
              })
            }
          />
          <Button
            secondary
            danger
            label={t("inventory.archiveProduct")}
            onPress={archive}
          />
        </ScrollView>
      )}
    </Page>
  );
}

function Detail({ label, value }) {
  return (
    <View className="w-1/2 p-2.5">
      <Text className="mt-0.75 text-xs leading-4.25 text-text-secondary">
        {label}
      </Text>
      <Text className="mt-0.75 text-[15px] leading-5.25 font-semibold text-text-primary">
        {value}
      </Text>
    </View>
  );
}

export function HistoryScreen() {
  const { t } = useTranslation();
  const { token } = useAuth();
  const { loadStockHistory } = useShopData();
  const params = useLocalSearchParams();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);
  const load = useCallback(
    async (refresh = false) => {
      if (!token) return;
      const current = ++requestId.current;
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError("");
      try {
        const list = await loadStockHistory({
          productId: params.productId ? String(params.productId) : "",
          forceRefresh: refresh,
        });
        if (current === requestId.current) setItems(list || []);
      } catch (e) {
        if (current === requestId.current) {
          showValidationAlert(e, t("validation.alertTitle"));
          setError(e.message);
        }
      } finally {
        if (current === requestId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [token, params.productId, loadStockHistory, t],
  );
  useFocusEffect(
    useCallback(() => {
      load(false);
    }, [load]),
  );
  return (
    <Page title={t("inventory.history")}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerClassName="gap-[9px] p-4 pb-12"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(true)}
            tintColor={theme.colors.primary}
          />
        }
        renderItem={({ item }) => (
          <View className="gap-1 rounded-xl border border-border bg-white p-3.25">
            <View className="flex-row justify-between gap-2.5">
              <Text className="text-sm leading-5 text-text-primary">
                {item.productName}
              </Text>
              <Text className="mt-0.75 text-xs leading-4.25 text-text-secondary">
                {new Date(item.createdAt).toLocaleString()}
              </Text>
            </View>
            <Text className="mt-0.75 text-xs leading-4.25 text-text-secondary">
              {t(
                `inventory.movement.${{ OPENING_STOCK: "opening", STOCK_IN: "in", STOCK_OUT: "out", STOCK_ADJUSTMENT: "adjustment" }[item.type] || "adjustment"}`,
              )}{" "}
              · {item.previousQuantity} → {item.newQuantity} {item.unit}
            </Text>
            <Text className="text-sm leading-5 text-text-primary">
              {item.reason} {item.notes ? `· ${item.notes}` : ""}
            </Text>
            <Text className="mt-0.75 text-xs leading-4.25 text-text-secondary">
              {item.performedByName}
            </Text>
          </View>
        )}
        ListEmptyComponent={
          loading ? (
            <View className="items-center justify-center py-12">
              <ActivityIndicator size="large" color={theme.colors.primary} />
            </View>
          ) : (
            <EmptyState
              icon="history"
              title={error || t("inventory.noHistory")}
              actionLabel={error ? t("common.retry") : undefined}
              onAction={error ? () => load(false) : undefined}
            />
          )
        }
        ListFooterComponent={<View className="h-6" />}
      />
    </Page>
  );
}

export function AlertsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { token } = useAuth();
  const { loadAlerts } = useShopData();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);
  const load = useCallback(
    async (refresh = false) => {
      if (!token) return;
      const current = ++requestId.current;
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError("");
      try {
        const list = await loadAlerts({ forceRefresh: refresh });
        if (current === requestId.current) setItems(list || []);
      } catch (e) {
        if (current === requestId.current) setError(e.message);
      } finally {
        if (current === requestId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [token, loadAlerts],
  );
  useFocusEffect(
    useCallback(() => {
      load(false);
    }, [load]),
  );
  return (
    <Page title={t("inventory.alerts")}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerClassName="gap-[9px] p-4 pb-12"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(true)}
            tintColor={theme.colors.primary}
          />
        }
        renderItem={({ item }) => (
          <View className="min-h-bottom-nav flex-row items-center gap-0.75 rounded-xl border border-border bg-white p-3">
            <View className="flex-1">
              <Text className="text-sm leading-5 text-text-primary">
                {item.name}
              </Text>
              <Text className="mt-0.75 text-xs leading-4.25 text-text-secondary">
                {item.quantity} {item.unit} ·{" "}
                {t(`inventory.status.${item.stockStatus}`)}
              </Text>
            </View>
            <Pressable
              className="min-h-10.5 justify-center rounded-[9px] bg-surface-tint px-3.25"
              onPress={() =>
                router.push({
                  pathname: "/stock/in",
                  params: { productId: item.id },
                })
              }
            >
              <Text className="font-bold text-primary">
                {t("inventory.stockIn")}
              </Text>
            </Pressable>
          </View>
        )}
        ListEmptyComponent={
          loading ? (
            <View className="items-center justify-center py-12">
              <ActivityIndicator size="large" color={theme.colors.primary} />
            </View>
          ) : (
            <EmptyState
              icon="bell-check-outline"
              title={error || t("inventory.noAlerts")}
              actionLabel={error ? t("common.retry") : t("inventory.stockIn")}
              onAction={
                error ? () => load(false) : () => router.push("/stock/in")
              }
            />
          )
        }
        ListFooterComponent={<View className="h-6" />}
      />
    </Page>
  );
}
