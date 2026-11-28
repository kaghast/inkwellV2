import React, { useState, useEffect, useCallback } from "react";
import { useNavigate, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import api, { formatApiError } from "@/lib/api";
import { isFirebaseAuthConfigured, signInWithGoogleFirebase } from "@/lib/firebase";
import { toast } from "sonner";
import { Feather } from "lucide-react";
import type { User } from "@/types";

type Tab = "login" | "register";

interface GoogleAuthConfig {
  oauth_configured: boolean;
  firebase_configured: boolean;
  redirect_uri?: string | null;
}

function resolveDestination(state: unknown): string {
  const from = (state as { from?: { pathname?: string; search?: string } | string } | null)?.from;
  if (typeof from === "string" && from.startsWith("/")) return from;
  if (from && typeof from === "object" && typeof from.pathname === "string") {
    return `${from.pathname}${from.search || ""}`;
  }
  return "/";
}

export default function Login() {
  const { user, setUser, loading } = useAuth();
  const nav = useNavigate();
  const location = useLocation();
  const [tab, setTab] = useState<Tab>("login");
  const [form, setForm] = useState({ email: "", password: "", name: "" });
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleConfig, setGoogleConfig] = useState<GoogleAuthConfig | null>(null);

  const dest = resolveDestination(location.state);

  const loadGoogleConfig = useCallback(async (): Promise<GoogleAuthConfig | null> => {
    try {
      const { data } = await api.get<GoogleAuthConfig>("/auth/google/config");
      setGoogleConfig(data);
      return data;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    loadGoogleConfig();
  }, [loadGoogleConfig]);

  // Surface any OAuth error redirected back via /login?error=...
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const oauthErr = params.get("error");
    if (oauthErr) {
      toast.error(oauthErr);
      params.delete("error");
      const nextSearch = params.toString();
      nav(`${location.pathname}${nextSearch ? `?${nextSearch}` : ""}`, { replace: true, state: location.state });
    }
  }, [location.pathname, location.search, location.state, nav]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      // Only trust OAuth results posted by our own callback page.
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === "OAUTH_AUTH_SUCCESS" && event.data?.user) {
        setGoogleBusy(false);
        setUser(event.data.user);
        toast.success("Google ile giriş yapıldı");
        nav(dest, { replace: true });
      } else if (event.data?.type === "OAUTH_AUTH_ERROR") {
        setGoogleBusy(false);
        toast.error(event.data.error || "Google ile giriş başarısız oldu");
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [nav, setUser, dest]);

  // If user is already authenticated, redirect to root or intended page
  if (!loading && user) {
    return <Navigate to={dest} replace />;
  }

  async function handleGoogleLogin() {
    if (googleBusy) return;
    setGoogleBusy(true);

    const cfg = googleConfig ?? (await loadGoogleConfig());
    const useServerOAuth = Boolean(cfg?.oauth_configured);
    const useFirebaseAuth = !useServerOAuth && Boolean(cfg?.firebase_configured) && isFirebaseAuthConfigured();

    if (useFirebaseAuth) {
      try {
        const { idToken } = await signInWithGoogleFirebase();
        const { data } = await api.post<User>("/auth/google/firebase", { idToken });
        setUser(data);
        toast.success("Google ile giriş yapıldı");
        nav(dest, { replace: true });
      } catch (err: any) {
        toast.error(formatApiError(err));
      } finally {
        setGoogleBusy(false);
      }
      return;
    }

    // Server-side Google OAuth 2.0: open popup synchronously before awaiting so browsers don't block it
    const width = 520;
    const height = 640;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;
    const popup = window.open(
      "about:blank",
      "google_oauth_popup",
      `width=${width},height=${height},left=${left},top=${top},scrollbars=yes,status=no,menubar=no`
    );

    try {
      const redirectUri = `${window.location.origin}/api/auth/google/callback`;
      const { data } = await api.get<{ url: string }>(
        `/auth/google/url?redirect_uri=${encodeURIComponent(redirectUri)}`
      );
      const authUrl = data?.url;
      if (!authUrl) {
        popup?.close();
        setGoogleBusy(false);
        toast.error("Google giriş adresi alınamadı");
        return;
      }

      if (popup && !popup.closed) {
        popup.location.href = authUrl;
        const poll = window.setInterval(() => {
          if (popup.closed) {
            window.clearInterval(poll);
            setGoogleBusy(false);
          }
        }, 600);
      } else {
        window.location.href = authUrl;
      }
    } catch (err: any) {
      popup?.close();
      setGoogleBusy(false);
      toast.error(formatApiError(err));
    }
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      if (tab === "login") {
        const { data } = await api.post<User>("/auth/login", { email: form.email, password: form.password });
        setUser(data);
        toast.success("Hoşgeldiniz");
      } else {
        const { data } = await api.post<User>("/auth/register", { email: form.email, password: form.password, name: form.name });
        setUser(data);
        toast.success("Hesap oluşturuldu");
      }
      nav(dest, { replace: true });
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 paper" data-testid="login-page">
      <div className="hidden lg:flex flex-col justify-between p-12 relative overflow-hidden border-r border-border" style={{ background: "hsl(var(--surface))" }}>
        <div className="flex items-center gap-2 text-foreground">
          <Feather className="w-5 h-5" strokeWidth={1.25} />
          <span className="font-serif text-2xl">Inkwell</span>
        </div>
        <div>
          <p className="text-xs tracking-[0.3em] uppercase text-muted-foreground mb-4">Bir günlük, bir defter</p>
          <h1 className="font-serif text-5xl lg:text-6xl leading-[0.95] tracking-tight">
            Düşüncelerinizi<br />
            <span className="text-[hsl(var(--accent-tag))]">mürekkep</span> gibi
            <br />kâğıda dökün.
          </h1>
          <p className="mt-6 text-muted-foreground max-w-md leading-relaxed">
            #etiket ve @kişi ile zenginleştirilmiş notlar, konum bilgisi, takvim ve
            tüm bunların hızlı erişilebilir bir akışı.
          </p>
        </div>
        <div className="font-mono text-xs text-muted-foreground">v1.0 — beta</div>
      </div>

      <div className="flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-sm">
          <div className="flex lg:hidden items-center gap-2 mb-8">
            <Feather className="w-5 h-5" strokeWidth={1.25} />
            <span className="font-serif text-2xl">Inkwell</span>
          </div>
          <h2 className="font-serif text-3xl lg:text-4xl mb-1">
            {tab === "login" ? "Tekrar hoşgeldiniz" : "Hesap oluşturun"}
          </h2>
          <p className="text-sm text-muted-foreground mb-8">
            {tab === "login" ? "Notlarınıza erişmek için giriş yapın" : "Birkaç saniyede başlayın"}
          </p>

          <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="w-full">
            <TabsList className="grid grid-cols-2 mb-6 bg-secondary">
              <TabsTrigger value="login" data-testid="tab-login">Giriş</TabsTrigger>
              <TabsTrigger value="register" data-testid="tab-register">Kayıt</TabsTrigger>
            </TabsList>
            <TabsContent value="login" />
            <TabsContent value="register" />
          </Tabs>

          <form onSubmit={submit} className="space-y-4">
            {tab === "register" && (
              <div className="space-y-1.5">
                <Label htmlFor="name" className="text-xs uppercase tracking-[0.2em]">İsim</Label>
                <Input
                  id="name"
                  data-testid="register-name-input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Adınız"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-xs uppercase tracking-[0.2em]">E-posta</Label>
              <Input
                id="email"
                type="email"
                data-testid={tab === "login" ? "login-email-input" : "register-email-input"}
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="siz@ornek.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-xs uppercase tracking-[0.2em]">Şifre</Label>
              <Input
                id="password"
                type="password"
                data-testid={tab === "login" ? "login-password-input" : "register-password-input"}
                required
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="••••••••"
              />
            </div>

            <Button
              type="submit"
              disabled={busy}
              data-testid={tab === "login" ? "login-submit-btn" : "register-submit-btn"}
              className="w-full bg-foreground text-background hover:bg-foreground/90 rounded-sm font-medium tracking-wide"
            >
              {busy ? "Bekleyin..." : tab === "login" ? "Giriş Yap" : "Hesap Oluştur"}
            </Button>
          </form>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div>
            <div className="relative flex justify-center text-xs uppercase tracking-[0.2em]">
              <span className="px-2 bg-background text-muted-foreground">veya</span>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            disabled={googleBusy}
            data-testid="google-login-btn"
            className="w-full rounded-sm border-foreground/20 hover:bg-secondary"
            onClick={handleGoogleLogin}
          >
            <svg className="w-4 h-4 mr-2" viewBox="0 0 24 24">
              <path fill="currentColor" d="M21.35 11.1h-9.17v2.97h5.27c-.23 1.36-1.62 3.99-5.27 3.99-3.17 0-5.76-2.62-5.76-5.86s2.59-5.86 5.76-5.86c1.8 0 3.01.77 3.7 1.43l2.53-2.43C16.84 3.92 14.66 3 12.18 3 7.13 3 3.04 7.04 3.04 12s4.09 9 9.14 9c5.28 0 8.78-3.71 8.78-8.93 0-.6-.06-1.06-.16-1.97z" />
            </svg>
            {googleBusy ? "Google ile bağlanılıyor..." : "Google ile devam et"}
          </Button>
        </div>
      </div>
    </div>
  );
}
