# DukaanVoice

Multilingual Kirana and retail shop-management application powered by **Expo (React Native + JavaScript + NativeWind)** and a **Node.js + Express + MongoDB** backend with optional **Google Gemini** voice/AI billing support.

## Project Structure

- `backend/` — Express 5 REST API, Mongoose models, Zod validation, JWT authentication, standalone & replica-set MongoDB transaction handling, LangGraph/Gemini AI agent, and demo seed script.
- `mobile/` — Expo Router + React Native (JavaScript) + NativeWind v5 + Tailwind CSS v4 + `i18next` (`en`, `hi`, `mr`) supporting Android, iOS, and Expo Web.

## App Screenshots

The screenshots below follow the shop setup and sign-in flow, then show the main app tabs.

### Shop setup and sign-in

| Shop registration | Login |
| --- | --- |
| <img src="screenShots/Shop-Registration.jpg" alt="Shop registration screen" width="220"><br>Register an owner account, enter shop details, and select a business category. | <img src="screenShots/Login-Screen.jpg" alt="Login screen" width="220"><br>Sign in to an existing shop account, with a voice-assistant prompt and a link to register a new shop. |

### Main app

| Home | Inventory |
| --- | --- |
| <img src="screenShots/Home-Dashboard.jpg" alt="Home dashboard screen" width="220"><br>Review today's sales, net margin, inventory and stock value, with shortcuts to common shop tasks. | <img src="screenShots/Inventory-Screen.jpg" alt="Inventory screen" width="220"><br>Search and filter products, check stock summaries, and access product and stock actions. |

| Voice assistant | Reports |
| --- | --- |
| <img src="screenShots/Voice-Assistant-Screen.jpg" alt="Voice assistant screen" width="220"><br>Ask questions or give billing instructions by voice or text, with example prompts to get started. | <img src="screenShots/Reports-Screen.jpg" alt="Reports screen" width="220"><br>Choose a reporting period and review sales, collections, profit, bills, stock value, and payment methods. |

| More |
| --- |
| <img src="screenShots/More-Screen.jpg" alt="More screen" width="220"><br>Open point of sale, sales history, customer khata, suppliers, purchases, supplier payments, language selection, and logout. |

## Prerequisites

- **Node.js** `>= 20` and **npm**
- **MongoDB** (local standalone `mongod`, MongoDB Atlas URI, or replica set)
- For native mobile builds/emulators: **Android Studio** (Android) or **Xcode** (iOS on macOS), or **Expo Go** / Dev Client

## 1. Install Dependencies

From the repository root:

```bash
npm run install:all
```

Or install separately:

```bash
npm --prefix backend install
npm --prefix mobile install
```

## 2. Configure Environment Variables

### Backend (`backend/.env` or root `.env`)

Copy `.env.example` into `backend/.env`:

```bash
cp .env.example backend/.env
```

Required variables in `backend/.env`:
- `PORT=5000`
- `MONGODB_URI=mongodb://127.0.0.1:27017/dukaanvoice`
- `JWT_SECRET=<at-least-32-character-random-secret>`
- Optional AI voice assistant key: `GOOGLE_API_KEY_1=<your-gemini-api-key>` and `GEMINI_MODEL=gemini-2.5-flash`

### Mobile (`mobile/.env`)

Copy `mobile/.env.example` into `mobile/.env`:

```bash
cp mobile/.env.example mobile/.env
```

Set `EXPO_PUBLIC_API_URL` according to your runtime target:
- **Expo Web (same machine):** `http://localhost:5000/api`
- **Android Emulator:** `http://10.0.2.2:5000/api`
- **iOS Simulator:** `http://localhost:5000/api`
- **Physical Device (Expo Go / Dev Client):** `http://<YOUR_LAN_IP>:5000/api`

Optional frontend variables in `mobile/.env`:
- `EXPO_PUBLIC_APP_ENV=development`
- `EXPO_PUBLIC_API_TIMEOUT_MS=15000`
- `EXPO_PUBLIC_AI_TIMEOUT_MS=100000`
- `EXPO_PUBLIC_CLIENT_KEY=` (optional client key sent via `x-client-key`; must match `CLIENT_API_KEY` in `backend/.env` if enabled. Never place backend secrets such as `JWT_SECRET`, `MONGODB_URI`, or `GOOGLE_API_KEY_1` in `mobile/.env`.)

## 3. Seed Demo Data (Optional)

Ensure MongoDB is running, then run the idempotent seed script from the root:

```bash
npm run seed
```

Demo login credentials created by the seed script:
- **Email:** `demo@dukaanvoice.in`
- **Password:** `Demo@1234`
- **Shop:** Samarth Kirana Stores (categories, 10 products with SKUs/barcodes, 2 suppliers, 4 customers, and sample cash/UPI/Udhar sales)

## 4. Run Locally

### Terminal 1 — Start Backend API

```bash
npm run backend:dev
```

(Or production mode: `npm run backend`)

### Terminal 2 — Start Mobile / Web App

- **Expo Dev Server (QR code + interactive launcher):**
  ```bash
  npm run mobile
  ```
- **Expo Web:**
  ```bash
  npm run web
  ```
- **Android (native dev build / emulator):**
  ```bash
  npm run android
  ```
- **iOS (native dev build / simulator, macOS only):**
  ```bash
  npm run ios
  ```

## 5. Tests & Linting

- Run backend tests:
  ```bash
  npm test
  ```
- Run mobile ESLint:
  ```bash
  npm run lint
  ```