# TASKFLOW

A full-stack personal task management web application built with **HTML5**, **CSS3**, **Vanilla JavaScript**, **Firebase Authentication**, and **Cloud Firestore**.

## Project Structure

- `index.html` — Protected task dashboard (sidebar views, KPI summary strip, search, filters, sorting, CRUD modals)
- `login.html` — Sign-in page with email/password and Google authentication
- `register.html` — Account creation page with validation
- `style.css` — Dark navy SaaS theme with violet/electric blue accents and glassmorphism cards
- `script.js` — Application controller for auth guards, real-time Firestore sync, filtering, sorting, and CRUD
- `firebase.js` — Modular Firebase SDK initialization, auth helpers, and Firestore operations
- `firestore.rules` — Hardened per-user Firestore security rules
- `firebase.json` — Firebase Hosting & Firestore configuration

## 1. Enable Email/Password & Google Auth in Firebase Console

1. Open [Firebase Console](https://console.firebase.google.com/) and select your project (`graceful-primacy-2vg3r` or your custom project).
2. Go to **Build > Authentication > Sign-in method**.
3. Click **Add new provider** (or edit existing providers):
   - Enable **Email/Password** and click **Save**.
   - Ensure **Google** is enabled with a support email selected.

## 2. Configure Firebase Credentials

- This workspace is pre-wired to `firebase-applet-config.json`.
- To point TASKFLOW to your own Firebase project:
  1. In Firebase Console, open **Project Settings > General > Your apps > Web app**.
  2. Copy your `firebaseConfig` object.
  3. Open `firebase.js`, paste your credentials into `CUSTOM_FIREBASE_CONFIG`, and set `USE_CUSTOM_CONFIG = true`.

## 3. Run Locally in VS Code

1. Open the project folder in VS Code.
2. Open the integrated terminal (`Ctrl + \``) and install dependencies:
   ```bash
   npm install
   ```
3. Start the local development server:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000` in your browser.

## 4. Deploy to Firebase Hosting

1. Install the Firebase CLI globally (if not already installed):
   ```bash
   npm install -g firebase-tools
   ```
2. Authenticate and initialize or select your project:
   ```bash
   firebase login
   firebase use --add
   ```
3. Build the production bundle and deploy both Firestore rules and Hosting:
   ```bash
   npm run build
   firebase deploy
   ```
