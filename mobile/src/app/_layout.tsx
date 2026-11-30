import { useEffect } from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import "../../global.css";
import AppProviders from "../AppProviders";
import { SafeAreaView } from "react-native-safe-area-context";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#F0FDF3" }}>
      <View className="flex-1 bg-background" style={{ flex: 1 }}>
        <AppProviders>
          <Stack screenOptions={{ headerShown: false }} />
        </AppProviders>
      </View>
    </SafeAreaView>
  );
}
