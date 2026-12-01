import { AuthProvider } from "./context/AuthContext";
import { LanguageProvider } from "./context/LanguageContext";
import { ShopDataProvider } from "./context/ShopDataContext";
import "./i18n";

export default function AppProviders({ children }) {
  return (
    <LanguageProvider>
      <AuthProvider>
        <ShopDataProvider>{children}</ShopDataProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}
