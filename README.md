# StockLedger — Inventory & Sales Management System

A full-stack, role-based Inventory, Point of Sale (POS), and Supplier Management application built with **React, Vite, Tailwind CSS, Express, Firebase Authentication, Cloud Firestore, and Firebase Cloud Functions**.

## Architecture

- `src/firebase/config.ts`: Modular Firebase SDK initialization (`firebase/app`, `firebase/auth`, `firebase/firestore`, `firebase/functions`) with named Firestore database support, App Check, and live `testConnection()`.
- `src/services/`: Modular database service layer (`productService.ts`, `salesService.ts`, `inventoryService.ts`, `userService.ts`, `supplierService.ts`, `reportService.ts`, `activityLogService.ts`) using `onSnapshot`, `runTransaction`, and `writeBatch`.
- `src/pages/` & `src/components/`: Responsive SaaS UI with Dashboard analytics (Recharts), Product Management, Inventory Ledger, POS Checkout, Sales History, Reports, Low-Stock Alerts, Suppliers & Supply Requests, Admin Account Management, Activity Logs, and Settings.
- `functions/src/index.js`: Firebase Cloud Functions (v2) with Secret Manager integration (`ADMIN_BOOTSTRAP_CODE`) and Admin SDK user provisioning.
- `firestore.rules` & `firestore.indexes.json`: Hardened zero-trust RBAC security rules and composite indexes.

## Firebase Console Setup & Access

1. Open [Firebase Console](https://console.firebase.google.com/project/mineral-fact-qc43l/overview) and select the provisioned project (`mineral-fact-qc43l`).
2. **Enable Email/Password Authentication**:
   - Go to **Authentication -> Sign-in method**.
   - Ensure **Google** is enabled and click **Add new provider -> Email/Password** to enable Email/Password login, password reset, and email verification.
3. **Database**:
   - Navigate to **Firestore Database** and select database `ai-studio-0b773b3c-0395-481d-9220-c6f6b958ee05`.

## Deploying Security Rules, Indexes, and Cloud Functions

Install Firebase CLI if not already installed:

```bash
npm install -g firebase-tools
firebase login
```

1. **Set the initial administrator bootstrap secret in Firebase Secret Manager** (never store secrets in frontend code):

```bash
firebase functions:secrets:set ADMIN_BOOTSTRAP_CODE
# Enter your bootstrap verification code (e.g. admin101) when prompted
```

2. **Deploy Firestore rules and composite indexes**:

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

3. **Deploy Cloud Functions** (requires Blaze plan on Firebase):

```bash
cd functions && npm install && cd ..
firebase deploy --only functions
```

## Local Development

```bash
npm install
cp .env.example .env
# Populate VITE_FIREBASE_* if overriding firebase-applet-config.json, and optionally ADMIN_BOOTSTRAP_CODE
npm run dev
```

Build for production:

```bash
npm run build
npm start
```
