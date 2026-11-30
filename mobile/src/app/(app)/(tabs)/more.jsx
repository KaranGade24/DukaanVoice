import { Pressable, ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useAuth } from "../../../context/AuthContext";
import theme from "../../../constants/theme";
import LanguageSelector from "../../../components/auth/LanguageSelector";
import { confirmDialog } from "../../../utils/dialog";

export default function MoreScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, shop, logout } = useAuth();

  const handleLogout = () => {
    confirmDialog({
      title: t("auth.logout"),
      message: shop?.shopName || "",
      confirmText: t("auth.logout"),
      cancelText: t("common.cancel"),
      destructive: true,
      onConfirm: async () => {
        await logout();
        router.replace("/(auth)/login");
      },
    });
  };

  return (
    <View className="flex-1 bg-background">
      <ScrollView contentContainerClassName="w-full max-w-135 self-center gap-5 p-5 pb-10">
        <Text className="text-2xl font-bold leading-8 text-text-primary">
          {t("tabs.more")}
        </Text>

        {shop || user ? (
          <View className="flex-row items-center gap-3 rounded-2xl border border-border-primary bg-surface-mint p-4">
            <View className="h-12 w-12 items-center justify-center rounded-full bg-white">
              <MaterialCommunityIcons
                name="storefront-outline"
                size={24}
                color={theme.colors.primary}
              />
            </View>
            <View className="min-w-0 flex-1">
              <Text className="text-base font-semibold text-text-primary">
                {shop?.shopName || t("more.shopProfile")}
              </Text>
              <Text className="text-xs text-text-secondary">
                {[
                  shop?.city,
                  user?.fullName
                    ? t("more.loggedInAs", { name: user.fullName })
                    : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </View>
          </View>
        ) : null}

        <View className="gap-2.5">
          {[
            ["pos.open", "/sales", "point-of-sale"],
            ["salesHistory.moreLabel", "/sales/history", "receipt-text-outline"],
            ["customers.moreLabel", "/customers", "book-account-outline"],
            ["supplierPurchase.suppliers", "/suppliers", "truck-delivery-outline"],
            ["supplierPurchase.purchases", "/purchases", "clipboard-list-outline"],
            [
              "supplierPurchase.supplierPayments",
              "/supplier-payments",
              "cash-check",
            ],
          ].map(([label, path, icon]) => (
            <Pressable
              key={path}
              accessibilityRole="button"
              onPress={() => router.push(path)}
              className="min-h-14.5 flex-row items-center justify-between rounded-card border border-border bg-white px-4"
            >
              <View className="flex-row items-center gap-3">
                <MaterialCommunityIcons
                  name={icon}
                  size={21}
                  color={theme.colors.primary}
                />
                <Text className="text-[15px] leading-5.25 font-semibold text-text-primary">
                  {t(label)}
                </Text>
              </View>
              <Text className="text-[26px] text-primary">›</Text>
            </Pressable>
          ))}
        </View>

        <LanguageSelector />

        <Pressable
          accessibilityRole="button"
          onPress={handleLogout}
          className="btn-destructive"
        >
          <MaterialCommunityIcons
            name="logout"
            size={18}
            color={theme.colors.error}
          />
          <Text className="ml-2 font-semibold text-error">
            {t("auth.logout")}
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}
