import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import "../../global.css";
import AppProviders from "../AppProviders";
import { SafeAreaView } from "react-native-safe-area-context";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <SafeAreaView className="flex-1">
      <AppProviders>
        <Stack screenOptions={{ headerShown: false }} />
      </AppProviders>
    </SafeAreaView>
  );
}
