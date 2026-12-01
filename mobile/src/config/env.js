import Constants from "expo-constants";

const configuredUrl = process.env.EXPO_PUBLIC_API_URL;
const expoHost =
  Constants.expoConfig?.hostUri?.split(":")[0] ||
  Constants.expoGoConfig?.debuggerHost?.split(":")[0];
const rawWebHost =
  typeof window !== "undefined" && window.location?.hostname
    ? window.location.hostname
    : null;
const webHost =
  rawWebHost && rawWebHost !== "dukaanvoice.local" ? rawWebHost : null;
const fallbackUrl = expoHost
  ? `http://${expoHost}:5000/api`
  : webHost
    ? `http://${webHost}:5000/api`
    : "http://localhost:5000/api";

// `localhost` points to the phone itself when the app runs on a physical
// device. Replace it with the machine hosting Expo so auth requests reach the
// local backend while keeping explicit non-local URLs unchanged.
const apiUrl = configuredUrl || fallbackUrl;
const usesLocalhost = /^(https?:\/\/)(localhost|127\.0\.0\.1)(:|\/|$)/i.test(
  apiUrl,
);
const resolvedUrl =
  usesLocalhost && expoHost
    ? apiUrl.replace(/^(https?:\/\/)(localhost|127\.0\.0\.1)/i, `$1${expoHost}`)
    : apiUrl;

const parsePositiveInt = (value, fallback) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export const API_BASE_URL = resolvedUrl.replace(/\/$/, "");
export const APP_ENV = (process.env.EXPO_PUBLIC_APP_ENV || "development").trim();
export const API_TIMEOUT_MS = parsePositiveInt(
  process.env.EXPO_PUBLIC_API_TIMEOUT_MS,
  15000,
);
export const AI_TIMEOUT_MS = parsePositiveInt(
  process.env.EXPO_PUBLIC_AI_TIMEOUT_MS,
  100000,
);
export const CLIENT_KEY = (process.env.EXPO_PUBLIC_CLIENT_KEY || "").trim();

