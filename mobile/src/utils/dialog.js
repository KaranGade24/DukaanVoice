import { Alert, Platform } from "react-native";

export const showAlert = (title, message = "") => {
  if (Platform.OS === "web" && typeof globalThis.alert === "function") {
    globalThis.alert(message ? `${title}\n\n${message}` : String(title || ""));
    return;
  }
  Alert.alert(title, message);
};

export const confirmDialog = ({
  title,
  message = "",
  confirmText = "OK",
  cancelText = "Cancel",
  destructive = false,
  onConfirm,
}) => {
  if (Platform.OS === "web" && typeof globalThis.confirm === "function") {
    const accepted = globalThis.confirm(
      message ? `${title}\n\n${message}` : String(title || ""),
    );
    if (accepted && onConfirm) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: cancelText, style: "cancel" },
    {
      text: confirmText,
      style: destructive ? "destructive" : "default",
      onPress: onConfirm,
    },
  ]);
};
