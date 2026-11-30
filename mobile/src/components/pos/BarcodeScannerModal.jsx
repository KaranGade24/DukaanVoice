import { useEffect, useRef } from "react";
import { Modal, Platform, Pressable, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import theme from "../../constants/theme";

export default function BarcodeScannerModal({
  visible,
  onScanned,
  onClose,
  t,
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const lockedRef = useRef(false);

  useEffect(() => {
    if (visible) {
      lockedRef.current = false;
      if (Platform.OS !== "web" && !permission?.granted) {
        requestPermission().catch(() => null);
      }
    }
  }, [visible, permission?.granted, requestPermission]);

  const handleScan = ({ data }) => {
    if (lockedRef.current || !data) return;
    lockedRef.current = true;
    onScanned(String(data).trim());
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View className="flex-1 justify-center bg-black/80 p-5">
        <View className="w-full max-w-120 gap-3.5 self-center overflow-hidden rounded-[20px] bg-white p-4">
          <View className="flex-row items-center justify-between">
            <Text className="text-lg font-semibold text-text-primary">
              {t("pos.scanBarcode")}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.close")}
              onPress={onClose}
              className="h-10 w-10 items-center justify-center rounded-full bg-surface-subtle"
            >
              <MaterialCommunityIcons
                name="close"
                size={21}
                color={theme.colors.textPrimary}
              />
            </Pressable>
          </View>

          {Platform.OS === "web" ? (
            <View className="items-center gap-3 rounded-2xl bg-surface-mint p-6">
              <MaterialCommunityIcons
                name="barcode-scan"
                size={40}
                color={theme.colors.primary}
              />
              <Text className="text-center text-sm text-text-secondary">
                {t("pos.scannerWebUnavailable")}
              </Text>
            </View>
          ) : !permission?.granted ? (
            <View className="items-center gap-3 rounded-2xl bg-surface-mint p-6">
              <MaterialCommunityIcons
                name="camera-off-outline"
                size={36}
                color={theme.colors.primary}
              />
              <Text className="text-center text-base font-semibold text-text-primary">
                {t("pos.scannerPermissionTitle")}
              </Text>
              <Text className="text-center text-sm text-text-secondary">
                {t("pos.scannerPermissionBody")}
              </Text>
              <Pressable
                onPress={() => requestPermission()}
                className="btn-primary mt-1"
              >
                <Text className="font-semibold text-white">
                  {t("common.retry")}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View className="h-72 overflow-hidden rounded-2xl bg-black">
              <CameraView
                style={{ flex: 1 }}
                facing="back"
                barcodeScannerSettings={{
                  barcodeTypes: [
                    "ean13",
                    "ean8",
                    "upc_a",
                    "upc_e",
                    "code128",
                    "code39",
                    "qr",
                  ],
                }}
                onBarcodeScanned={handleScan}
              />
            </View>
          )}

          <Text className="text-center text-xs text-text-secondary">
            {t("pos.scannerHint")}
          </Text>
        </View>
      </View>
    </Modal>
  );
}
