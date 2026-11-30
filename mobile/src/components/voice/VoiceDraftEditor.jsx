import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, Text, TextInput, View } from "react-native";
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

  return (
    <View className="voice-confirmation-card">
      <Text className="voice-draft-title">{t("home.voiceReviewBill")}</Text>

      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={onOpenCustomerPicker}
        className={`min-h-11 flex-row items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
          needsUdharCustomer
            ? "border-[#D97706] bg-warning-bg"
            : "border-border bg-white"
        }`}
      >
        <View className="min-w-0 flex-1 flex-row items-center gap-2">
          <MaterialCommunityIcons
            name="account-outline"
            size={18}
            color={needsUdharCustomer ? "#B45309" : theme.colors.primary}
          />
          <View className="min-w-0 flex-1">
            <Text
              numberOfLines={1}
              className="text-xs font-semibold text-text-primary"
            >
              {draft.customer?.name
                ? `${t("pos.customer")}: ${draft.customer.name}`
                : t("pos.walkIn")}
            </Text>
            {needsUdharCustomer ? (
              <Text className="text-[11px] text-[#B45309]">
                {t("pos.selectCustomerForUdhar")}
              </Text>
            ) : null}
          </View>
        </View>
        <Text className="text-xs font-bold text-primary">
          {draft.customer?.name
            ? t("pos.changeCustomer")
            : t("home.voiceSelectCustomer")}
        </Text>
      </Pressable>

      {draft.cart.map((line) => (
        <BillLineItem
          key={String(line.productId)}
          product={{
            ...line,
            id: String(line.productId),
            quantity: line.stock,
          }}
          quantity={line.quantity}
          subtotal={Number(line.sellingPrice) * Number(line.quantity)}
          onQuantityChange={(value) => onQuantityChange(line.productId, value)}
          t={t}
        />
      ))}

      <View className="voice-draft-row">
        <Text className="voice-draft-note">{t("pos.subtotal")}</Text>
        <Text className="voice-draft-note">
          {money(
            draft.cart.reduce(
              (sum, line) =>
                sum + Number(line.sellingPrice) * Number(line.quantity),
              0,
            ),
          )}
        </Text>
      </View>

      <View className="voice-draft-row">
        <Text className="voice-draft-note">{t("pos.discount")}</Text>
        <TextInput
          value={discount}
          onChangeText={onDiscountChange}
          selectTextOnFocus
          keyboardType="decimal-pad"
          editable={!busy}
          className={`voice-draft-input ${busy ? "opacity-50" : ""}`}
        />
      </View>

      <View className="voice-draft-row">
        <Text className="voice-draft-title">{t("pos.total")}</Text>
        <Text className="voice-draft-title">{money(total)}</Text>
      </View>

      <Text className="voice-draft-note">{t("pos.paymentMethod")}</Text>
      <PaymentMethodSelector
        value={paymentMethod}
        onChange={onPaymentChange}
        t={t}
        disabled={busy}
      />

      <Text className="voice-draft-note">{t("pos.amountReceived")}</Text>
      <TextInput
        value={received}
        onChangeText={onReceivedChange}
        selectTextOnFocus
        keyboardType="decimal-pad"
        editable={!receivedDisabled}
        className={`voice-draft-input ${receivedDisabled ? "opacity-50" : ""}`}
      />

      <Text className="voice-draft-note">
        {balanceDue > 0 ? t("pos.balanceDue") : t("pos.change")}:{" "}
        {money(balanceDue > 0 ? balanceDue : changeDue)}
      </Text>
      <Text className="voice-draft-note">
        {pending ? t("home.voiceConfirmHint") : t("home.voicePaymentRequired")}
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: busy }}
        onPress={onSave}
        disabled={busy}
        className={`btn-primary ${busy ? "opacity-50" : ""}`}
      >
        <Text className="text-label-md font-bold text-on-primary">
          {t("home.voiceSaveDraft")}
        </Text>
      </Pressable>

      {pending ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            onPress={onConfirm}
            disabled={busy}
            className={`btn-primary ${busy ? "opacity-50" : ""}`}
          >
            <Text className="text-label-md font-bold text-on-primary">
              {t("home.voiceConfirm")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            onPress={onCancel}
            disabled={busy}
          >
            <Text className={`voice-draft-cancel ${busy ? "opacity-50" : ""}`}>
              {t("home.voiceCancel")}
            </Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}
