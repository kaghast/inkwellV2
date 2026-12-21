import crypto from "crypto";
import fs from "fs";
import path from "path";
import axios from "axios";
import jwt from "jsonwebtoken";
import type { Request } from "express";

const FIREBASE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

let cachedFirebaseCerts: Record<string, string> = {};
let firebaseCertsExpiresAt = 0;

/** Trims whitespace and strips accidental matching surrounding quotes from env vars. */
export function cleanEnv(value: string | undefined | null): string {
  let s = String(value ?? "").trim();
  if (
    s.length >= 2 &&
    ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))
  ) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

export function googleClientConfig(): { clientId: string; clientSecret: string } {
  return {
    clientId: cleanEnv(process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID),
    clientSecret: cleanEnv(process.env.GOOGLE_CLIENT_SECRET),
  };
}

export function isServerGoogleOAuthConfigured(): boolean {
  const { clientId, clientSecret } = googleClientConfig();
  return Boolean(clientId && clientSecret);
}

let cachedFirebaseProjectId: string | null | undefined;

export function getFirebaseProjectId(): string | null {
  const fromEnv = cleanEnv(process.env.FIREBASE_PROJECT_ID);
  if (fromEnv) return fromEnv;
  if (cachedFirebaseProjectId !== undefined) return cachedFirebaseProjectId;
  try {
    const configPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, "utf8"));
      const projectId = cleanEnv(parsed?.projectId);
      if (projectId && projectId !== "remixed-project-id") {
        cachedFirebaseProjectId = projectId;
        return cachedFirebaseProjectId;
      }
    }
  } catch {
    /* ignore malformed config */
  }
  cachedFirebaseProjectId = null;
  return null;
}

function firstHeader(v: unknown): string {
  return String(Array.isArray(v) ? v[0] : v || "")
    .split(",")[0]
    .trim();
}

export function isHttpsRequest(req: Request): boolean {
  const proto = firstHeader(req.headers["x-forwarded-proto"]).toLowerCase();
  if (proto) return proto === "https";
  return Boolean(req.secure || req.protocol === "https");
}

export function requestOrigin(req: Request): string {
  const fixedBase = cleanEnv(process.env.PUBLIC_BASE_URL);
  if (fixedBase) return fixedBase.replace(/\/+$/, "");
  const host = firstHeader(req.headers["x-forwarded-host"]) || firstHeader(req.headers.host) || "localhost:3000";
  const proto = firstHeader(req.headers["x-forwarded-proto"]) || (req.secure ? "https" : "http");
  return `${proto}://${host}`.replace(/\/+$/, "");
}

/**
 * Resolves the exact Google OAuth redirect_uri.
 * Priority:
 *   1. GOOGLE_REDIRECT_URI env var (explicit override)
 *   2. PUBLIC_BASE_URL + /api/auth/google/callback
 *   3. Validated requestedRedirect (same host as request or allowed CORS origin)
 *   4. Proxy-aware request origin + /api/auth/google/callback
 */
export function resolveGoogleRedirectUri(
  req: Request,
  requestedRedirect?: string,
  allowedOrigins: string[] = []
): string | null {
  const explicit = cleanEnv(process.env.GOOGLE_REDIRECT_URI);
  if (explicit) return explicit.replace(/\/+$/, "");

  const fixedBase = cleanEnv(process.env.PUBLIC_BASE_URL);
  if (fixedBase) return `${fixedBase.replace(/\/+$/, "")}/api/auth/google/callback`;

  const reqHost = firstHeader(req.headers["x-forwarded-host"]) || firstHeader(req.headers.host) || "";

  if (requestedRedirect && typeof requestedRedirect === "string") {
    const trimmed = requestedRedirect.trim().replace(/\/+$/, "");
    if (!/^https?:\/\/[^/\s]+\/(api\/)?auth\/google\/callback$/.test(trimmed)) {
      return null;
    }
    try {
      const u = new URL(trimmed);
      const origin = u.origin;
      const matchesHost = Boolean(reqHost && u.host.toLowerCase() === reqHost.toLowerCase());
      const matchesCors = allowedOrigins.some((o) => o.toLowerCase() === origin.toLowerCase());
      if (!matchesHost && !matchesCors) {
        return null;
      }
      return trimmed;
    } catch {
      return null;
    }
  }

  return `${requestOrigin(req)}/api/auth/google/callback`;
}

interface CachedExchange<T> {
  promise: Promise<T>;
  expiresAt: number;
}

const OAUTH_EXCHANGE_TTL_MS = 45_000;
const OAUTH_EXCHANGE_MAX_ENTRIES = 200;
const recentOAuthExchanges = new Map<string, CachedExchange<any>>();

/**
 * Deduplicates concurrent or immediately repeated Google OAuth code exchanges
 * for the exact same (purpose, code, state) pair. Prevents `invalid_grant` when
 * a browser/Service Worker navigation preload or proxy retry hits the callback
 * URL twice with the same single-use authorization code.
 */
export function dedupeOAuthExchange<T>(
  purpose: string,
  code: string,
  rawState: string,
  fn: () => Promise<T>,
  ttlMs = OAUTH_EXCHANGE_TTL_MS
): Promise<T> {
  const now = Date.now();
  for (const [k, v] of recentOAuthExchanges) {
    if (v.expiresAt <= now) recentOAuthExchanges.delete(k);
  }

  const key = crypto
    .createHash("sha256")
    .update(`${purpose}:${code}:${rawState}`)
    .digest("hex");

  const existing = recentOAuthExchanges.get(key);
  if (existing && existing.expiresAt > now) {
    return existing.promise as Promise<T>;
  }

  if (recentOAuthExchanges.size >= OAUTH_EXCHANGE_MAX_ENTRIES) {
    const oldestKey = recentOAuthExchanges.keys().next().value;
    if (oldestKey) recentOAuthExchanges.delete(oldestKey);
  }

  const promise = Promise.resolve()
    .then(fn)
    .catch((err) => {
      // Never cache failed exchanges so transient errors can be retried cleanly
      recentOAuthExchanges.delete(key);
      throw err;
    });

  recentOAuthExchanges.set(key, { promise, expiresAt: now + ttlMs });
  return promise;
}

/** Translates Google OAuth 2.0 errors into actionable Turkish diagnostics. */
/**
 * The reason behind an error, for people. A failed database query is reported
 * by its cause ("column ... does not exist", "connect ECONNREFUSED ...")
 * instead of the query text, which says nothing about why it failed.
 */
export function describeError(err: any): string {
  const msg = String(err?.message || err || "").trim();
  if (/^Failed query:/i.test(msg)) {
    const cause = err?.cause;
    const why = String(cause?.message || cause || "").trim();
    const code = cause?.code ? ` [${cause.code}]` : "";
    if (/Aborted\(\)/.test(why)) return `Veritabanı hatası: gömülü veritabanı (PGlite) açılamıyor, veri klasörü bozulmuş olabilir (${why})`;
    return why ? `Veritabanı hatası: ${why}${code}` : "Veritabanı sorgusu başarısız oldu (ayrıntı yok)";
  }
  return msg || "Beklenmeyen bir hata oluştu";
}

export function formatGoogleOAuthError(err: any, redirectUri?: string): string {
  const g = err?.response?.data || {};
  const code = String(g.error || "").trim();
  const desc = String(g.error_description || "").trim();

  switch (code) {
    case "invalid_client":
      return "Google OAuth istemci bilgileri geçersiz (invalid_client). Sunucudaki GOOGLE_CLIENT_ID ve GOOGLE_CLIENT_SECRET değerlerinin doğru ve tırnaksız olduğundan emin olun.";
    case "invalid_grant":
      return `Google yetkilendirme kodu geçersiz veya süresi dolmuş (invalid_grant${desc && desc !== code ? `: ${desc}` : ""}). Lütfen tekrar giriş yapın; sorun sürerse Google Cloud Console'daki yönlendirme adresini (redirect URI) kontrol edin.`;
    case "redirect_uri_mismatch":
      return `Google yönlendirme adresi uyuşmuyor (redirect_uri_mismatch). Google Cloud Console'da Authorized redirect URIs listesine '${redirectUri || "/api/auth/google/callback"}' adresini ekleyin.`;
    case "invalid_request":
      return `Google isteği geçersiz buldu (invalid_request${desc ? `: ${desc}` : ""}). GOOGLE_CLIENT_ID ve yönlendirme adresini kontrol edin.`;
    case "unauthorized_client":
      return "Bu Google OAuth istemcisi bu işlem için yetkilendirilmemiş (unauthorized_client).";
    case "access_denied":
      return "Google giriş izni iptal edildi (access_denied).";
    default:
      if (code) {
        return `Google: ${code}${desc && desc !== code ? ` (${desc})` : ""}`;
      }
      return err?.message ? describeError(err) : "Google ile giriş sırasında beklenmeyen bir hata oluştu";
  }
}

async function fetchFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && Object.keys(cachedFirebaseCerts).length > 0 && now < firebaseCertsExpiresAt) {
    return cachedFirebaseCerts;
  }

  const res = await axios.get<Record<string, string>>(FIREBASE_CERTS_URL, { timeout: 10000 });
  const certs = res.data || {};
  if (typeof certs !== "object" || Object.keys(certs).length === 0) {
    throw new Error("Firebase doğrulama sertifikaları alınamadı");
  }

  let maxAgeSec = 3600;
  const cc = String(res.headers?.["cache-control"] || "");
  const m = cc.match(/max-age=(\d+)/i);
  if (m) {
    const parsed = Number(m[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      maxAgeSec = Math.min(parsed, 86400);
    }
  }

  cachedFirebaseCerts = certs;
  firebaseCertsExpiresAt = now + maxAgeSec * 1000;
  return certs;
}

export interface VerifiedFirebaseProfile {
  uid: string;
  email: string;
  name: string;
  picture: string | null;
}

/**
 * Cryptographically verifies a Firebase Auth ID token using Google's official
 * Secure Token public X.509 certificates (RS256) without requiring Firebase Admin IAM.
 */
export async function verifyFirebaseIdToken(
  idToken: string,
  expectedProjectId?: string | null
): Promise<VerifiedFirebaseProfile> {
  const projectId = cleanEnv(expectedProjectId ?? getFirebaseProjectId());
  if (!projectId) {
    throw new Error("Firebase projesi yapılandırılmamış");
  }
  if (typeof idToken !== "string" || idToken.length < 40 || idToken.length > 16384) {
    throw new Error("Geçersiz kimlik belirteci");
  }

  const decodedComplete = jwt.decode(idToken, { complete: true }) as
    | { header?: { alg?: string; kid?: string } }
    | null;
  const header = decodedComplete?.header;
  if (!header || header.alg !== "RS256" || !header.kid) {
    throw new Error("Kimlik belirteci imzası geçersiz");
  }

  let certs = await fetchFirebasePublicCerts(false);
  let cert = certs[header.kid];
  if (!cert) {
    // Keys rotate periodically; refresh once before rejecting.
    certs = await fetchFirebasePublicCerts(true);
    cert = certs[header.kid];
  }
  if (!cert) {
    throw new Error("Kimlik belirteci anahtarı doğrulanamadı");
  }

  const payload = jwt.verify(idToken, cert, {
    algorithms: ["RS256"],
    audience: projectId,
    issuer: `https://securetoken.google.com/${projectId}`,
  }) as jwt.JwtPayload;

  const uid = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const email = typeof payload.email === "string" ? payload.email.toLowerCase().trim() : "";
  const emailVerified = payload.email_verified === true;
  if (!uid || !email) {
    throw new Error("Google hesabından e-posta bilgisi alınamadı");
  }
  if (!emailVerified) {
    throw new Error("Google hesabının e-posta adresi doğrulanmamış");
  }

  const name =
    typeof payload.name === "string" && payload.name.trim()
      ? payload.name.trim()
      : email.split("@")[0];
  const picture =
    typeof payload.picture === "string" && payload.picture.trim() ? payload.picture.trim() : null;

  return { uid, email, name, picture };
}
