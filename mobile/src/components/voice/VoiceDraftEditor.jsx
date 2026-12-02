import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, Text, TextInput, View } from "react-native";
import { clsx } from "clsx";
import theme from "../../constants/theme";
import BillLineItem from "../pos/BillLineItem";
import PaymentMethodSelector from "../pos/PaymentMethodSelector";

const money = (value) => `₹${Number(value || 0).toFixed(2)}`;

export default function VoiceDraftEditor({
  draft,
  pending,
  busy,
  discount,
  received,
  total,
  balanceDue,
  changeDue,
  t,
  onQuantityChange,
  onDiscountChange,
  onReceivedChange,
  onPaymentChange,
  onOpenCustomerPicker,
  onSave,
  onConfirm,
  onCancel,
}) {
  if (!draft?.cart?.length) return null;

  const paymentMethod = draft.billingPreview?.paymentMethod || "CASH";
  const receivedDisabled = busy || paymentMethod === "UDHAR";
  const needsUdharCustomer = paymentMethod === "UDHAR" && !draft.customer?.id;
  const subtotal = draft.cart.reduce(
    (sum, line) => sum + Number(line.sellingPrice) * Number(line.quantity || 0),
    0,
  );
  const unitCount = draft.cart.reduce(
    (sum, line) => sum + Number(line.quantity || 0),
    0,
  );
  const discountNumber = Number(discount);
  const discountValid =
    discount === "" ||
    (Number.isFinite(discountNumber) &&
      discountNumber >= 0 &&
      discountNumber <= subtotal);
  const receivedNumber = Number(received);
  const receivedValid =
    paymentMethod === "UDHAR" ||
    received === "" ||
    (Number.isFinite(receivedNumber) && receivedNumber >= 0);

  return (
    <View className="my-2.5 rounded-2xl border border-border bg-white p-3.5 shadow-sm">
      <View className="mb-2 flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1 flex-row items-center gap-2">
          <MaterialCommunityIcons
            name="basket-outline"
            size={20}
            color={theme.colors.primary}
          />
          <Text
            numberOfLines={1}
            className="text-[15px] font-semibold text-text-primary"
          >
            {t("home.voiceReviewBill")}
          </Text>
          <Text className="rounded-[7px] bg-surface-mint px-1.75 py-0.75 text-[11px] font-semibold text-primary">
            {draft.cart.length} · {unitCount} {t("pos.units")}
          </Text>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={onOpenCustomerPicker}
        className={clsx(
          "mb-2 min-h-12 flex-row items-center justify-between gap-2 rounded-xl border px-3 py-2",
          needsUdharCustomer
            ? "border-[#D97706] bg-warning-bg"
            : draft.customer?.id
              ? "border-border-primary bg-surface-mint"
              : "border-border bg-surface-subtle",
          busy && "opacity-60",
        )}
      >
        <View className="min-w-0 flex-1 flex-row items-center gap-2">
          <MaterialCommunityIcons
            name="account-outline"
            size={20}
            color={needsUdharCustomer ? "#B45309" : theme.colors.primary}
          />
          <View className="min-w-0 flex-1">
            <Text
              numberOfLines={1}
              className="text-xs font-semibold text-text-primary"
            >
              {draft.customer?.name ? draft.customer.name : t("pos.walkIn")}
            </Text>
            <Text numberOfLines={1} className="text-[11px] text-text-secondary">
              {needsUdharCustomer
                ? t("pos.selectCustomerForUdhar")
                : draft.customer?.name
                  ? `${draft.customer.phone ? `${draft.customer.phone} · ` : ""}${t("pos.outstanding")}: ${money(draft.customer.outstandingBalance || 0)}`
                  : t("pos.selectCustomer")}
            </Text>
          </View>
        </View>
        <Text className="text-xs font-bold text-primary">
          {draft.customer?.name
            ? t("pos.changeCustomer")
            : t("home.voiceSelectCustomer")}
        </Text>
      </Pressable>

      <View>
        {draft.cart.map((line, index) => (
          <View key={String(line.productId)}>
            <BillLineItem
              product={{
                ...line,
                id: String(line.productId),
                quantity: line.stock,
              }}
              quantity={line.quantity}
              subtotal={Number(line.sellingPrice) * Number(line.quantity || 0)}
              onQuantityChange={(value) =>
                onQuantityChange(line.productId, value)
              }
              t={t}
            />
            {index < draft.cart.length - 1 ? (
              <View className="h-px bg-border" />
            ) : null}
          </View>
        ))}
      </View>

      <View className="my-2 h-px bg-border" />

      <View className="flex-row items-center justify-between gap-2.5 py-1.25">
        <Text className="text-xs font-medium text-text-secondary">
          {t("pos.subtotal")}
        </Text>
        <Text className="text-sm text-text-primary">{money(subtotal)}</Text>
      </View>

      <View className="flex-row items-center justify-between gap-2.5 py-1.25">
        <Text className="text-xs font-medium text-text-secondary">
          {t("pos.discount")}
        </Text>
        <TextInput
          value={discount}
          onChangeText={onDiscountChange}
          selectTextOnFocus
          keyboardType="decimal-pad"
          accessibilityLabel={t("pos.discount")}
          editable={!busy}
          className={clsx(
            "min-h-9.5 min-w-22 rounded-lg border px-2.5 text-right text-sm text-text-primary",
            discountValid ? "border-border bg-white" : "border-error bg-error-bg",
            busy && "opacity-50",
          )}
        />
      </View>

      <View className="flex-row items-center justify-between py-2">
        <Text className="text-[15px] font-semibold text-text-primary">
          {t("pos.total")}
        </Text>
        <Text className="text-lg font-bold text-primary">{money(total)}</Text>
      </View>

      <Text className="mb-1.5 text-xs font-medium text-text-secondary">
        {t("pos.paymentMethod")}
      </Text>
      <PaymentMethodSelector
        value={paymentMethod}
        onChange={onPaymentChange}
        t={t}
        disabled={busy}
      />

      <View className="mt-2 flex-row items-center justify-between gap-2.5 py-1.25">
        <Text className="min-w-0 flex-1 text-xs font-medium text-text-secondary">
          {paymentMethod === "UDHAR"
            ? t("pos.creditSaleHint")
            : paymentMethod === "CASH"
              ? t("pos.amountReceived")
              : t("pos.amountPaid")}
        </Text>
        <TextInput
          value={received}
          onChangeText={onReceivedChange}
          selectTextOnFocus
          keyboardType="decimal-pad"
          editable={!receivedDisabled}
          placeholder={total.toFixed(2)}
          accessibilityLabel={
            paymentMethod === "CASH"
              ? t("pos.amountReceived")
              : t("pos.amountPaid")
          }
          className={clsx(
            "min-h-9.5 min-w-22 rounded-lg border px-2.5 text-right text-sm text-text-primary",
            !receivedValid
              ? "border-error bg-error-bg"
              : receivedDisabled
                ? "border-border bg-surface-subtle opacity-60"
                : "border-border bg-white",
          )}
        />
      </View>

      <View className="flex-row items-center justify-between gap-2.5 py-1.25">
        <Text className="text-xs font-medium text-text-secondary">
          {balanceDue > 0 ? t("pos.balanceDue") : t("pos.change")}
        </Text>
        <Text
          className={clsx(
            "text-sm font-bold",
            balanceDue > 0 ? "text-[#B45309]" : "text-primary",
          )}
        >
          {money(balanceDue > 0 ? balanceDue : changeDue)}
        </Text>
      </View>

      <View
        className={clsx(
          "mt-2 rounded-xl px-3 py-2",
          pending ? "bg-surface-mint" : "bg-surface-subtle",
        )}
      >
        <Text
          className={clsx(
            "text-xs leading-4.5",
            pending ? "font-medium text-primary" : "text-text-secondary",
          )}
        >
          {pending ? t("home.voiceConfirmHint") : t("home.voicePaymentRequired")}
        </Text>
      </View>

      <View className="mt-3 gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          onPress={onSave}
          disabled={busy}
          className={clsx(
            "min-h-11 flex-row items-center justify-center gap-2 rounded-button border border-primary bg-white px-4 py-2.5",
            busy && "opacity-50",
          )}
        >
          <MaterialCommunityIcons
            name="content-save-outline"
            size={18}
            color={theme.colors.primary}
          />
          <Text className="text-sm font-semibold text-primary">
            {t("home.voiceSaveDraft")}
          </Text>
        </Pressable>

        {pending ? (
          <View className="flex-row items-center gap-2">
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              onPress={onCancel}
              disabled={busy}
              className={clsx(
                "min-h-12 items-center justify-center rounded-button border border-border bg-surface-subtle px-4 py-3",
                busy && "opacity-50",
              )}
            >
              <Text className="text-sm font-semibold text-error">
                {t("home.voiceCancel")}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              onPress={onConfirm}
              disabled={busy}
              className={clsx(
                "min-h-12 flex-1 flex-row items-center justify-center gap-2 rounded-button bg-primary px-4 py-3",
                busy && "opacity-50",
              )}
            >
              <MaterialCommunityIcons
                name="check-circle-outline"
                size={19}
                color="#FFFFFF"
              />
              <Text className="text-sm font-bold text-white">
                {t("home.voiceConfirm")}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}
