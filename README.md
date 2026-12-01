# DukaanVoice

Multilingual Kirana and retail shop-management application powered by **Expo (React Native + JavaScript + NativeWind)** and a **Node.js + Express + MongoDB** backend with optional **Google Gemini** voice/AI billing support.

## Project Structure

- `backend/` — Express 5 REST API, Mongoose models, Zod validation, JWT authentication, standalone & replica-set MongoDB transaction handling, LangGraph/Gemini AI agent, and demo seed script.
- `mobile/` — Expo Router + React Native (JavaScript) + NativeWind v5 + Tailwind CSS v4 + `i18next` (`en`, `hi`, `mr`) supporting Android, iOS, and Expo Web.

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