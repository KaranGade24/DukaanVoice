import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../context/AuthContext";
import {
  archiveAgentConversation,
  cancelAgentAction,
  confirmAgentAction,
  getAgentConversation,
  listAgentConversations,
  sendAgentMessage,
  updateAgentDraft,
} from "../../services/aiAgentService";
import theme from "../../constants/theme";
import useSpeechInput from "../../hooks/useSpeechInput";
import VoiceDraftEditor from "./VoiceDraftEditor";
import VoiceAssistantMessage from "./VoiceAssistantMessage";
import { calculateBillTotals } from "../pos/billCalculations";
import CustomerPickerModal from "../customers/CustomerPickerModal";
import SaleSummary from "../sales/SaleSummary";
import { printReceipt, shareReceiptPdf } from "../../utils/receipt";
import { showAlert } from "../../utils/dialog";

const speechErrorKeys = {
  permission: "home.voiceSpeechPermission",
  service: "home.voiceSpeechServiceUnavailable",
  language: "home.voiceSpeechLanguageUnavailable",
  network: "home.voiceSpeechNetworkError",
  unavailable: "home.voiceSpeechUnavailable",
};

export default function VoiceScreen() {
  const { t, i18n } = useTranslation();
  const { token } = useAuth();
  const [text, setText] = useState("");
  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [pending, setPending] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [discountInput, setDiscountInput] = useState("0");
  const [receivedInput, setReceivedInput] = useState("0");
  const [historyVisible, setHistoryVisible] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [customerPickerVisible, setCustomerPickerVisible] = useState(false);
  const [completedSale, setCompletedSale] = useState(null);
  const speech = useSpeechInput(i18n.resolvedLanguage || i18n.language);

  const resetChat = () => {
    if (busy) return;
    setConversationId(null);
    setMessages([]);
    setDraft(null);
    setPending(null);
    setDiscountInput("0");
    setReceivedInput("0");
    setText("");
    speech.clear();
  };

  const openHistory = async () => {
    setHistoryVisible(true);
    setHistoryLoading(true);
    try {
      const list = await listAgentConversations(token);
      setConversations(Array.isArray(list) ? list : []);
    } catch (error) {
      showAlert(t("home.voiceError"), error.message || t("home.voiceRequestFailed"));
    } finally {
      setHistoryLoading(false);
    }
  };

  const selectConversation = async (id) => {
    setHistoryVisible(false);
    setBusy(true);
    try {
      const convo = await getAgentConversation(token, id);
      setConversationId(convo.id);
      setMessages(convo.messages || []);
      setDraft({
        cart: convo.cart || [],
        customer: convo.customer || null,
        billingPreview: convo.billingPreview || null,
      });
      setPending(null);
      setDiscountInput(String(convo.billingPreview?.discount || 0));
      setReceivedInput(String(convo.billingPreview?.amountReceived || 0));
    } catch (error) {
      showAlert(t("home.voiceError"), error.message || t("home.voiceRequestFailed"));
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveConversation = async (id) => {
    try {
      await archiveAgentConversation(token, id);
      setConversations((current) => current.filter((item) => item.id !== id));
      if (conversationId === id) resetChat();
    } catch (error) {
      showAlert(t("home.voiceError"), error.message || t("home.voiceRequestFailed"));
    }
  };

  const send = async (overrideMessage) => {
    const input = (
      typeof overrideMessage === "string"
        ? overrideMessage
        : speech.transcript || text
    ).trim();
    if (!input || busy || speech.listening) return;
    setText("");
    speech.clear();
    setMessages((items) => [...items, { role: "user", content: input }]);
    setBusy(true);
    try {
      const language = (i18n.resolvedLanguage || i18n.language || "en").split(
        "-",
      )[0];
      const result = await sendAgentMessage(
        token,
        input,
        conversationId,
        undefined,
        ["en", "hi", "mr"].includes(language) ? language : "en",
      );
      setConversationId(result.conversationId);
      setMessages((items) => [
        ...items,
        {
          role: "assistant",
          content: result.message,
          toolResults: result.toolResults || [],
        },
      ]);
      setDraft(result.data || null);
      setPending(result.data?.pendingAction || null);
      setDiscountInput(String(result.data?.billingPreview?.discount || 0));
      setReceivedInput(
        String(result.data?.billingPreview?.amountReceived || 0),
      );
    } catch (error) {
      setText(input);
      setMessages((items) => [
        ...items,
        {
          role: "assistant",
          content: error.message || t("home.voiceRequestFailed"),
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const updateQuantity = (productId, value) =>
    setDraft((current) =>
      current
        ? {
            ...current,
            cart: current.cart.map((line) =>
              String(line.productId) === String(productId)
                ? { ...line, quantity: Math.max(0, Number(value) || 0) }
                : line,
            ),
          }
        : current,
    );

  const saveDraft = async (customerOverride) => {
    if (!conversationId || busy || !draft) return;
    const chosenCustomer =
      customerOverride === undefined ? draft.customer : customerOverride;
    setBusy(true);
    try {
      const result = await updateAgentDraft(token, conversationId, {
        items: draft.cart
          .filter((line) => Number(line.quantity) > 0)
          .map((line) => ({
            productId: String(line.productId),
            quantity: Number(line.quantity),
          })),
        discount: Number(discountInput) || 0,
        paymentMethod: draft.billingPreview?.paymentMethod || "CASH",
        amountReceived:
          (draft.billingPreview?.paymentMethod || "CASH") === "UDHAR"
            ? 0
            : Number(receivedInput) || 0,
        ...(chosenCustomer?.id ? { customerId: chosenCustomer.id } : {}),
      });
      setDraft(result.data);
      setPending(result.data?.pendingAction || null);
      setDiscountInput(String(result.data?.billingPreview?.discount || 0));
      setReceivedInput(
        String(result.data?.billingPreview?.amountReceived || 0),
      );
    } catch (error) {
      showAlert(
        t("home.voiceError"),
        error.message || t("home.voiceRequestFailed"),
      );
    } finally {
      setBusy(false);
    }
  };

  const changePayment = async (paymentMethod) => {
    setDraft((current) =>
      current
        ? {
            ...current,
            billingPreview: {
              ...current.billingPreview,
              paymentMethod,
              amountReceived: paymentMethod === "UDHAR" ? 0 : grandTotal,
            },
          }
        : current,
    );
    setReceivedInput(paymentMethod === "UDHAR" ? "0" : grandTotal.toFixed(2));
  };

  const { total: grandTotal } = calculateBillTotals(draft?.cart, discountInput);

  const amountReceived =
    draft?.billingPreview?.paymentMethod === "UDHAR"
      ? 0
      : Math.max(0, Number(receivedInput) || 0);

  const balanceDue =
    draft?.billingPreview?.paymentMethod === "UDHAR"
      ? grandTotal
      : Math.max(0, grandTotal - amountReceived);

  const changeDue =
    draft?.billingPreview?.paymentMethod === "CASH"
      ? Math.max(0, amountReceived - grandTotal)
      : 0;

  const previousTotal = useRef(null);

  useEffect(() => {
    const method = draft?.billingPreview?.paymentMethod || "CASH";
    const oldTotal = previousTotal.current;
    if (oldTotal !== null && oldTotal !== grandTotal && method !== "UDHAR") {
      if (
        method !== "CASH" ||
        Math.round((Number(receivedInput) || 0) * 100) ===
          Math.round(oldTotal * 100)
      )
        setReceivedInput(grandTotal.toFixed(2));
    }
    previousTotal.current = grandTotal;
  }, [grandTotal, draft?.billingPreview?.paymentMethod, receivedInput]);

  const confirm = async () => {
    if (!pending || busy) return;
    if (
      (draft?.billingPreview?.paymentMethod || "CASH") === "UDHAR" &&
      !draft?.customer?.id
    ) {
      showAlert(t("home.voiceError"), t("pos.selectCustomerForUdhar"));
      setCustomerPickerVisible(true);
      return;
    }
    setBusy(true);
    try {
      const result = await confirmAgentAction(
        token,
        conversationId,
        pending.confirmationToken,
      );
      setPending(null);
      setDraft(null);
      setCompletedSale(result.sale || null);
    } catch (error) {
      if (error.status > 0 && error.status < 500) {
        setPending(null);
        setDraft(null);
      }
      showAlert(
        t("home.voiceError"),
        error.message || t("home.voiceRequestFailed"),
      );
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (conversationId)
      await cancelAgentAction(token, conversationId).catch(() => null);
    setPending(null);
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

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 20}
    >
      <View className="w-full max-w-135 flex-1 self-center p-4">
        <View className="flex-row items-center justify-between gap-2 pb-4">
          <View className="min-w-0 flex-1 flex-row items-center gap-3">
            <View className="h-11 w-11 items-center justify-center rounded-full bg-surface-mint">
              <MaterialCommunityIcons
                name="microphone-outline"
                size={24}
                color={theme.colors.primary}
              />
            </View>
            <View className="min-w-0 flex-1">
              <Text
                numberOfLines={1}
                className="text-lg font-semibold leading-6 text-text-primary"
              >
                {t("home.voiceScreenTitle")}
              </Text>
              <Text
                numberOfLines={1}
                className="text-xs leading-4.5 text-text-secondary"
              >
                {t("home.voiceScreenSubtitle")}
              </Text>
            </View>
          </View>
          <View className="flex-row items-center gap-1.5">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("home.voiceHistory")}
              onPress={openHistory}
              className="h-10 w-10 items-center justify-center rounded-full border border-border bg-white"
            >
              <MaterialCommunityIcons
                name="history"
                size={20}
                color={theme.colors.primary}
              />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("home.voiceNewChat")}
              onPress={resetChat}
              className="h-10 w-10 items-center justify-center rounded-full border border-border bg-white"
            >
              <MaterialCommunityIcons
                name="square-edit-outline"
                size={20}
                color={theme.colors.primary}
              />
            </Pressable>
          </View>
        </View>

        <ScrollView
          className="flex-1"
          contentContainerClassName="pb-4"
          keyboardShouldPersistTaps="handled"
        >
          {!messages.length ? (
            <View className="gap-2.5 rounded-2xl border border-border bg-white p-4">
              <Text className="text-[15px] leading-5.25 font-semibold text-text-primary">
                {t("home.voiceExamplesTitle")}
              </Text>
              {[
                t("home.voiceExampleOne"),
                t("home.voiceExampleTwo"),
                t("home.voiceExampleThree"),
              ].map((example) => (
                <Pressable
                  key={example}
                  accessibilityRole="button"
                  onPress={() => send(example)}
                  className="min-h-11 flex-row items-center justify-between rounded-xl border border-border-primary bg-surface-mint px-3.5 py-2.5"
                >
                  <Text className="flex-1 text-sm leading-5 text-text-primary">
                    {example}
                  </Text>
                  <MaterialCommunityIcons
                    name="arrow-top-right"
                    size={16}
                    color={theme.colors.primary}
                  />
                </Pressable>
              ))}
            </View>
          ) : null}
          {messages.map((item, index) => (
            <View
              key={index}
              className={
                item.role === "user"
                  ? "my-1.25 max-w-[90%] self-end rounded-2xl border border-border-primary bg-surface-mint px-3.5 py-2.5"
                  : "my-1.25 w-full self-start rounded-2xl border border-border bg-white p-3.5"
              }
            >
              {item.role === "assistant" ? (
                <VoiceAssistantMessage
                  content={item.content}
                  t={t}
                  toolResults={item.toolResults}
                />
              ) : (
                <Text className="text-sm leading-5 text-text-primary">
                  {item.content}
                </Text>
              )}
            </View>
          ))}
          {busy ? (
            <ActivityIndicator color={theme.colors.primary} className="my-3" />
          ) : null}
          <VoiceDraftEditor
            draft={draft}
            pending={pending}
            busy={busy}
            discount={discountInput}
            received={receivedInput}
            total={grandTotal}
            balanceDue={balanceDue}
            changeDue={changeDue}
            t={t}
            onQuantityChange={updateQuantity}
            onDiscountChange={setDiscountInput}
            onReceivedChange={setReceivedInput}
            onPaymentChange={changePayment}
            onOpenCustomerPicker={() => setCustomerPickerVisible(true)}
            onSave={() => saveDraft()}
            onConfirm={confirm}
            onCancel={cancel}
          />
        </ScrollView>

        {speech.listening ? (
          <Text className="pt-1.25 text-xs leading-4.25 text-primary">
            {t("home.voiceListening")}
          </Text>
        ) : null}
        {speech.error ? (
          <Text className="pt-1.25 text-xs leading-4.25 text-error">
            {t(speechErrorKeys[speech.error] || speechErrorKeys.unavailable)}
          </Text>
        ) : null}
        <View className="flex-row items-end gap-2 pt-3">
          <TextInput
            value={speech.transcript || text}
            onChangeText={(value) => {
              speech.clear();
              setText(value);
            }}
            placeholder={t("home.voicePlaceholder")}
            className="max-h-30 min-h-12 flex-1 rounded-xl border border-border bg-white p-3 text-text-primary"
            multiline
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(
              speech.listening
                ? "home.voiceStopListening"
                : "home.voiceStartListening",
            )}
            onPress={speech.listening ? speech.stop : speech.start}
            disabled={busy}
            className={
              speech.listening
                ? "h-12 w-12 items-center justify-center rounded-xl bg-error"
                : "h-12 w-12 items-center justify-center rounded-xl bg-secondary"
            }
          >
            <MaterialCommunityIcons
              name={speech.listening ? "stop" : "microphone-outline"}
              size={21}
              color="#fff"
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("home.voiceSend")}
            onPress={() => send()}
            disabled={
              busy || speech.listening || !(speech.transcript || text).trim()
            }
            className={
              busy || speech.listening || !(speech.transcript || text).trim()
                ? "h-12 w-12 items-center justify-center rounded-xl bg-primary opacity-45"
                : "h-12 w-12 items-center justify-center rounded-xl bg-primary"
            }
          >
            <MaterialCommunityIcons name="send" size={21} color="#fff" />
          </Pressable>
        </View>
      </View>

      <CustomerPickerModal
        visible={customerPickerVisible}
        selectedId={draft?.customer?.id || null}
        onSelect={(selected) => {
          setDraft((current) =>
            current ? { ...current, customer: selected } : current,
          );
          if (conversationId && draft) {
            saveDraft(selected || null);
          }
        }}
        onClose={() => setCustomerPickerVisible(false)}
        token={token}
        t={t}
      />

      <Modal
        visible={historyVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setHistoryVisible(false)}
      >
        <View className="flex-1 justify-end bg-black/45">
          <View className="max-h-[75%] w-full max-w-135 self-center rounded-t-[22px] bg-white px-4 pt-4 pb-6">
            <View className="mb-3 flex-row items-center justify-between">
              <Text className="text-lg font-semibold text-text-primary">
                {t("home.voiceHistory")}
              </Text>
              <Pressable
                onPress={() => setHistoryVisible(false)}
                className="h-10 w-10 items-center justify-center rounded-full bg-surface-subtle"
              >
                <MaterialCommunityIcons
                  name="close"
                  size={20}
                  color={theme.colors.textPrimary}
                />
              </Pressable>
            </View>
            {historyLoading ? (
              <ActivityIndicator
                color={theme.colors.primary}
                className="my-6"
              />
            ) : (
              <FlatList
                data={conversations}
                keyExtractor={(item) => item.id}
                contentContainerClassName="gap-2 pb-4"
                ListEmptyComponent={
                  <Text className="py-6 text-center text-sm text-text-secondary">
                    {t("home.voiceNoHistory")}
                  </Text>
                }
                renderItem={({ item }) => (
                  <View className="flex-row items-center justify-between gap-2 rounded-xl border border-border bg-surface-subtle p-3">
                    <Pressable
                      onPress={() => selectConversation(item.id)}
                      className="min-w-0 flex-1"
                    >
                      <Text
                        numberOfLines={1}
                        className="text-sm font-semibold text-text-primary"
                      >
                        {item.title}
                      </Text>
                      <Text className="text-xs text-text-secondary">
                        {new Date(item.updatedAt).toLocaleString()}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("home.voiceArchive")}
                      onPress={() => handleArchiveConversation(item.id)}
                      className="h-10 w-10 items-center justify-center rounded-full"
                    >
                      <MaterialCommunityIcons
                        name="delete-outline"
                        size={20}
                        color={theme.colors.textSecondary}
                      />
                    </Pressable>
                  </View>
                )}
              />
            )}
          </View>
        </View>
      </Modal>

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
                  {t("home.voiceSaleComplete")}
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
                    {t("common.close")}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}
