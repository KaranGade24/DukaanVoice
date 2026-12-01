import { Pressable, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import theme from "../../constants/theme";

export default function EmptyState({
  icon = "inbox-outline",
  title,
  body,
  clearLabel,
  onClear,
  actionLabel,
  onAction,
  compact = false,
}) {
  return (
    <View
      className={
        compact
          ? "items-center justify-center gap-2 px-4 py-6"
          : "items-center justify-center gap-2.5 px-5 py-9"
      }
    >
      <View className="h-14 w-14 items-center justify-center rounded-full border border-border bg-white">
        <MaterialCommunityIcons
          name={icon}
          size={28}
          color={theme.colors.muted}
        />
      </View>
      {title ? (
        <Text className="text-center text-base font-semibold leading-6 text-text-primary">
          {title}
        </Text>
      ) : null}
      {body ? (
        <Text className="max-w-75 text-center text-xs leading-4.5 text-text-secondary">
          {body}
        </Text>
      ) : null}
      {(onClear && clearLabel) || (onAction && actionLabel) ? (
        <View className="mt-2 flex-row flex-wrap items-center justify-center gap-2.5">
          {onClear && clearLabel ? (
            <Pressable
              accessibilityRole="button"
              onPress={onClear}
              className="min-h-12 justify-center rounded-xl border border-primary bg-white px-4 py-2.5"
            >
              <Text className="text-sm font-semibold text-primary">
                {clearLabel}
              </Text>
            </Pressable>
          ) : null}
          {onAction && actionLabel ? (
            <Pressable
              accessibilityRole="button"
              onPress={onAction}
              className="min-h-12 justify-center rounded-xl bg-primary px-5 py-2.5"
            >
              <Text className="text-sm font-bold text-white">
                {actionLabel}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
