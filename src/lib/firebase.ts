import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User as FirebaseUser,
  signOut,
} from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";

// Initialize Firebase App instance safely (singleton)
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
export const auth = getAuth(app);

// Provider for Google Drive backups. Google Calendar is connected separately
// through the server (Settings > Google Takvim), so it survives reloads.
export const googleServicesProvider = new GoogleAuthProvider();
googleServicesProvider.addScope("https://www.googleapis.com/auth/drive.file");
googleServicesProvider.setCustomParameters({
  prompt: "consent",
  access_type: "offline",
});

// Lightweight provider dedicated to Google Sign-In (basic profile & email only)
const googleSignInProvider = new GoogleAuthProvider();
googleSignInProvider.setCustomParameters({
  prompt: "select_account",
});

export function isFirebaseAuthConfigured(): boolean {
  const cfg = firebaseConfig as Record<string, string | undefined>;
  return Boolean(
    cfg?.apiKey &&
      cfg?.projectId &&
      cfg.projectId !== "remixed-project-id" &&
      cfg?.authDomain
  );
}

// Cache the access token in memory (never in localStorage per security guidelines)
let cachedGoogleAccessToken: string | null = null;
let cachedFirebaseUser: FirebaseUser | null = null;

// Auth state listener
onAuthStateChanged(auth, async (user) => {
  cachedFirebaseUser = user;
  if (!user) {
    cachedGoogleAccessToken = null;
  }
});

/**
 * Sign in with Google via Firebase Auth popup and return a verified ID token
 * to exchange for an Inkwell server session.
 */
export async function signInWithGoogleFirebase(): Promise<{
  idToken: string;
  email: string | null;
  name: string | null;
  picture: string | null;
}> {
  try {
    const result = await signInWithPopup(auth, googleSignInProvider);
    const idToken = await result.user.getIdToken(true);
    cachedFirebaseUser = result.user;
    return {
      idToken,
      email: result.user.email,
      name: result.user.displayName,
      picture: result.user.photoURL,
    };
  } catch (error: any) {
    const code = String(error?.code || "");
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      throw new Error("Google giriş penceresi kapatıldı.");
    }
    if (code === "auth/popup-blocked") {
      throw new Error("Tarayıcı açılır pencereyi engelledi. Lütfen bu site için açılır pencerelere izin verin.");
    }
    if (code === "auth/unauthorized-domain" || error?.message?.includes("unauthorized-domain")) {
      const currentHost = typeof window !== "undefined" ? window.location.hostname : "bu alan adı";
      throw new Error(
        `'${currentHost}' alan adı Firebase Console > Authentication > Settings > Authorized domains listesinde tanımlı değil.`
      );
    }
    if (code === "auth/operation-not-allowed") {
      throw new Error("Firebase Console > Authentication > Sign-in method bölümünde Google sağlayıcısı etkinleştirilmemiş.");
    }
    if (code === "auth/invalid-api-key") {
      throw new Error("Firebase API anahtarı geçersiz. firebase-applet-config.json dosyasını kontrol edin.");
    }
    throw error;
  }
}

/**
 * Sign in or re-authenticate with Google using popup to obtain Google Drive and Calendar OAuth access token
 */
export async function connectGoogleServices(): Promise<{ user: FirebaseUser; accessToken: string }> {
  try {
    const result = await signInWithPopup(auth, googleServicesProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error("Google erişim belirteci (access token) alınamadı.");
    }

    cachedGoogleAccessToken = credential.accessToken;
    cachedFirebaseUser = result.user;

    return {
      user: result.user,
      accessToken: cachedGoogleAccessToken,
    };
  } catch (error: any) {
    console.error("Google services connection error:", error);
    if (error?.code === "auth/unauthorized-domain" || error?.message?.includes("unauthorized-domain")) {
      const currentHost = typeof window !== "undefined" ? window.location.hostname : "bu alan adı";
      throw new Error(`'${currentHost}' adresi Firebase Console > Authentication > Settings > Authorized Domains listesine eklenmelidir.`);
    }
    throw error;
  }
}

// Aliases for compatibility
export const connectGoogleDrive = connectGoogleServices;

/**
 * Get current Google Access Token
 */
export function getGoogleAccessToken(): string | null {
  return cachedGoogleAccessToken;
}
export const getDriveAccessToken = getGoogleAccessToken;

/**
 * Set Google Access Token in memory
 */
export function setGoogleAccessToken(token: string | null) {
  cachedGoogleAccessToken = token;
}
export const setDriveAccessToken = setGoogleAccessToken;

/**
 * Get current authenticated Firebase user
 */
export function getFirebaseUser(): FirebaseUser | null {
  return cachedFirebaseUser || auth.currentUser;
}

/**
 * Disconnect Google Services
 */
export async function disconnectGoogleServices(): Promise<void> {
  cachedGoogleAccessToken = null;
  try {
    await signOut(auth);
  } catch {
    /* ignore */
  }
}
export const disconnectGoogleDrive = disconnectGoogleServices;
