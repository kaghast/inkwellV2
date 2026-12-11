import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import {
  Feather,
  Plus,
  Calendar,
  CalendarRange,
  FileText,
  Network,
  MapPin,
  Kanban as KanbanIcon,
  Settings,
  Bell,
  CheckCheck,
  Clock,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  Home,
  Inbox as InboxIcon,
  Compass,
  Briefcase,
  Share2,
  Layers,
  Search,
  Sparkles,
  BookOpen,
  CalendarDays,
  Telescope,
  Library,
  ListTree,
  Flame,
  ListChecks,
  ChevronDown,
  Check,
  BarChart3,
} from "lucide-react";
import { toast } from "sonner";
import CaptureBar from "@/components/capture/CaptureBar";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { ALL_SPACES_ID } from "@/lib/activeSpace";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useReminders } from "@/contexts/ReminderContext";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import SettingsDialog from "@/components/SettingsDialog";
import { DrawerTabsBar } from "@/components/NoteDrawer";
import type { User } from "@/types";

interface Props {
  onLeftSidebarToggle?: () => void;
  onRightSidebarToggle?: () => void;
  showSidebarToggles?: boolean;
}

export default function AppMenubar({
  onLeftSidebarToggle,
  onRightSidebarToggle,
  showSidebarToggles = false,
}: Props) {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const { reminders, unreadCount, markAsRead, markAllAsRead } = useReminders();
  const { inbox, openPalette, spaces, activeSpace, activeSpaceId, setActiveSpaceId, allSpaces } = useWorkspace();
  const activeSpaces = spaces.filter((s) => !s.archived);
  const totalObjects = activeSpaces.reduce((sum, s) => sum + (s.object_count || 0), 0);
  const selectedSpaceId = allSpaces ? ALL_SPACES_ID : activeSpaceId;
  const scopeLabel = allSpaces ? "Tüm çalışma alanları" : activeSpace?.name || "Çalışma alanı";
  const chooseSpace = (id: string) => {
    if (id === selectedSpaceId) return;
    if (id === ALL_SPACES_ID) {
      setActiveSpaceId(ALL_SPACES_ID);
      toast.success("Tüm çalışma alanları gösteriliyor");
      return;
    }
    const found = activeSpaces.find((s) => s.space_id === id);
    if (found) {
      setActiveSpaceId(found.space_id);
      toast.success(`Aktif çalışma alanı: ${found.name}`);
    }
  };
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const u = user as User | false | null;

  const initials = ((u && u.name) || (u && u.email) || "?").slice(0, 2).toUpperCase();

  const sortedReminders = [...reminders].sort(
    (a, b) => new Date(b.targetIso).getTime() - new Date(a.targetIso).getTime()
  );

  // Grouped, collapsible navigation (see UX_REDESIGN_PLAN.md). Explore and
  // Work open as flyouts so the rail stays short.
  type NavItem = { label: string; path: string; icon: any; testId: string; badge?: number; match?: (p: string) => boolean };
  const needsReview = inbox?.needs_review || 0;
  const primaryNav: NavItem[] = [
    // The Inbox lives inside Today now; its badge shows on Bugün
    { label: "Bugün", path: "/", icon: Sun, testId: "nav-today", badge: needsReview, match: (p) => p === "/" || p === "/home" || p.startsWith("/today") || p.startsWith("/inbox") },
    { label: "Bilgi · Bütün notlar", path: "/all-notes", icon: FileText, testId: "nav-all-notes", match: (p) => p === "/all-notes" || p === "/notes" },
    { label: "Raporlar", path: "/reports", icon: BarChart3, testId: "nav-reports", match: (p) => p.startsWith("/reports") },
  ];
  const groups: Array<{ label: string; icon: any; testId: string; items: NavItem[] }> = [
    {
      label: "Defter",
      icon: BookOpen,
      testId: "nav-journal",
      items: [
        { label: "Aylık kayıt", path: "/journal/month", icon: CalendarDays, testId: "nav-journal-month", match: (p) => p.startsWith("/journal/month") },
        { label: "Gelecek kaydı", path: "/journal/future", icon: Telescope, testId: "nav-journal-future" },
        { label: "Kayıtlar", path: "/journal/bullets", icon: ListChecks, testId: "nav-journal-bullets" },
        { label: "Alışkanlıklar", path: "/journal/habits", icon: Flame, testId: "nav-journal-habits", match: (p) => p.startsWith("/journal/habits") },
        { label: "Koleksiyonlar", path: "/journal/collections", icon: Library, testId: "nav-journal-collections", match: (p) => p.startsWith("/journal/collections") },
        { label: "Dizin", path: "/journal", icon: ListTree, testId: "nav-journal-index" },
      ],
    },
    {
      label: "Keşfet",
      icon: Compass,
      testId: "nav-explore",
      items: [
        { label: "Alan haritası", path: "/graph", icon: Network, testId: "nav-graph" },
        { label: "Ağ görünümü", path: "/network", icon: Share2, testId: "nav-network" },
        { label: "Harita", path: "/map", icon: MapPin, testId: "nav-map" },
        { label: "Zaman çizelgesi", path: "/timeline", icon: CalendarRange, testId: "nav-timeline" },
        { label: "Günlük akış", path: "/feed", icon: Calendar, testId: "nav-daily", match: (p) => p === "/feed" || /^\/(day|week|month)\//.test(p) },
      ],
    },
    {
      label: "Yapay Zeka",
      icon: Sparkles,
      testId: "nav-ai",
      items: [
        { label: "Ask Inkwell", path: "/ask", icon: Sparkles, testId: "nav-ask" },
        { label: "Beklenmedik bağlantılar", path: "/network?panel=unexpected", icon: Share2, testId: "nav-unexpected", match: () => false },
        { label: "Yapay zeka ayarları", path: "/settings?tab=ai", icon: Settings, testId: "nav-ai-settings", match: () => false },
      ],
    },
    {
      label: "İş",
      icon: Briefcase,
      testId: "nav-work",
      items: [
        { label: "Kanban", path: "/kanban", icon: KanbanIcon, testId: "nav-kanban" },
        { label: "Bugünün görevleri", path: "/", icon: CheckCheck, testId: "nav-work-today" },
      ],
    },
  ];
  const isActive = (item: NavItem) => (item.match ? item.match(location.pathname) : location.pathname === item.path);

  const railLink = (item: NavItem) => {
    const Icon = item.icon;
    const active = isActive(item);
    return (
      <Link
        key={item.testId}
        to={item.path}
        data-testid={item.testId}
        title={item.label}
        aria-label={item.badge ? `${item.label} (${item.badge})` : item.label}
        className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all group relative cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          active ? "bg-primary/15 text-primary border border-primary/25 shadow-2xs font-semibold" : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
        }`}
      >
        {active && <span className="absolute -left-2 top-1/2 -translate-y-1/2 w-1 h-4 bg-primary rounded-r-full" />}
        <Icon className="w-4 h-4" strokeWidth={active ? 2 : 1.75} />
        {!!item.badge && (
          <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-amber-500 text-[9px] font-bold leading-4 text-white text-center" data-testid={`${item.testId}-badge`}>
            {item.badge > 99 ? "99+" : item.badge}
          </span>
        )}
        <span className="absolute left-14 px-2.5 py-1 bg-popover text-popover-foreground text-xs font-medium rounded-md shadow-md border border-border pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity z-50 whitespace-nowrap">
          {item.label}
        </span>
      </Link>
    );
  };

  return (
    <>
      {/* 1. TOP HEADER (Header'ı tamamen kaldırma - Inkwell logo ve başlık sağda, bildirimler ve kişisel menü sağda) */}
      <header
        className="fixed top-0 left-0 lg:left-16 right-0 h-14 z-30 bg-background/95 backdrop-blur-md border-b border-border flex items-center justify-between px-3 sm:px-5 select-none"
        data-testid="app-header"
      >
        {/* Left: mobile menu toggle and open drawer tabs */}
        <div className="flex items-center gap-2 min-w-0 max-w-[40%] md:max-w-none md:flex-1 md:basis-0">
          <Button
            size="icon"
            variant="ghost"
            className="lg:hidden h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
            onClick={() => setMobileMenuOpen(true)}
            data-testid="mobile-menubar-toggle-btn"
          >
            <Menu className="w-4 h-4" strokeWidth={1.5} />
          </Button>
          <DrawerTabsBar />
        </div>

        {/* Center: universal capture and search */}
        {u && u.user_id && (
          <div className="flex items-center justify-center gap-1 flex-1 md:flex-[2] min-w-0 max-w-2xl mx-2" data-testid="header-capture-area">
            <CaptureBar />
            <Button
              size="sm"
              variant="ghost"
              className="h-8 shrink-0 gap-1.5 px-2 text-muted-foreground hover:text-foreground"
              onClick={() => openPalette("search")}
              title="Ara ve komutlar (Ctrl/⌘ K)"
              aria-label="Ara ve komutlar"
              data-testid="header-search-btn"
            >
              <Search className="w-4 h-4" />
              <kbd className="hidden xl:inline font-mono text-[10px]">Ctrl K</kbd>
            </Button>
          </div>
        )}

        {/* Right Area: Inkwell Logo + Başlık & Bildirimler & Tema & Kişisel Menü */}
        <div className="flex items-center justify-end gap-2 sm:gap-3 shrink-0 md:shrink md:flex-1 md:basis-0 md:min-w-0">
          {/* Inkwell Logo ve Başlık + Çalışma Alanı Seçici (Header üzerinde sağda) */}
          <div className="flex items-center gap-1.5">
            <Link
              to="/"
              className="hidden sm:flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-muted/50 transition-colors group cursor-pointer"
              data-testid="header-logo-link"
            >
              <div className="w-7 h-7 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-all shadow-2xs">
                <Feather className="w-3.5 h-3.5" strokeWidth={1.75} />
              </div>
              <div className="flex flex-col">
                <span className="font-serif text-base font-bold tracking-tight text-foreground leading-none">
                  Inkwell
                </span>
                <span className="hidden sm:inline-block text-[9px] font-mono text-muted-foreground leading-none mt-0.5">
                  v2
                </span>
              </div>
            </Link>

            {/* Çalışma Alanı Dropdown Seçici (Inkwell logosunun hemen yanında) */}
            {u && u.user_id && activeSpaces.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    data-testid="header-workspace-switcher"
                    title={allSpaces ? "Tüm çalışma alanları gösteriliyor" : `Aktif çalışma alanı: ${scopeLabel}`}
                    className="flex items-center gap-1.5 h-8 px-2 sm:px-2.5 rounded-lg border border-border/80 bg-card/80 hover:bg-muted/70 hover:border-border text-xs font-medium text-foreground transition-colors cursor-pointer max-w-[116px] sm:max-w-[160px]"
                  >
                    {allSpaces ? (
                      <Layers className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: activeSpace?.color || "#6366f1" }}
                      />
                    )}
                    <span className="truncate">{scopeLabel}</span>
                    <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60 bg-popover border-border shadow-xl mt-1">
                  <DropdownMenuLabel className="text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5" /> Çalışma Alanları
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => chooseSpace(ALL_SPACES_ID)}
                    data-testid="header-workspace-option-all"
                    className={`cursor-pointer flex items-center gap-2 ${allSpaces ? "bg-primary/10 text-primary font-semibold" : ""}`}
                  >
                    <Layers className="w-3.5 h-3.5 shrink-0" />
                    <span className="flex-1 truncate">Tüm çalışma alanları</span>
                    <span className="text-[10px] font-mono text-muted-foreground">{totalObjects}</span>
                    {allSpaces && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <div className="max-h-64 overflow-y-auto">
                    {activeSpaces.map((s) => {
                      const selected = !allSpaces && s.space_id === activeSpaceId;
                      return (
                        <DropdownMenuItem
                          key={s.space_id}
                          onClick={() => chooseSpace(s.space_id)}
                          data-testid={`header-workspace-option-${s.space_id}`}
                          className={`cursor-pointer flex items-center gap-2 ${selected ? "bg-primary/10 text-primary font-semibold" : ""}`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: s.color || "#6366f1" }}
                          />
                          <span className="flex-1 truncate">{s.name}</span>
                          <span className="text-[10px] font-mono text-muted-foreground">{s.object_count}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                        </DropdownMenuItem>
                      );
                    })}
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => navigate("/settings?tab=spaces")}
                    data-testid="header-workspace-manage"
                    className="cursor-pointer text-muted-foreground hover:text-foreground"
                  >
                    <Settings className="w-3.5 h-3.5 mr-2" /> Çalışma alanlarını yönet
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>

          <div className="h-4 w-[1px] bg-border/80 hidden sm:block" />

          {/* Quick New Note Button for Mobile */}
          <Link
            to="/new"
            className="lg:hidden flex items-center gap-1 text-xs px-2.5 py-1.5 bg-primary text-primary-foreground font-semibold rounded-md shadow-2xs hover:opacity-90 transition-opacity"
            data-testid="mobile-quick-new-note-btn"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">Yeni Not</span>
          </Link>

          {/* Notifications Dropdown (Bildirimler - Header üzerinde sağda) */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                className="relative h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer rounded-lg"
                data-testid="header-notifications-btn"
                title="Bildirimler & Hatırlatmalar"
              >
                <Bell className="w-4 h-4" strokeWidth={1.5} />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 px-1 py-0.2 min-w-4 h-4 bg-[hsl(var(--accent-tag))] text-white text-[9px] font-mono font-bold rounded-full flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-80 bg-popover border-border p-0 shadow-xl mt-1">
              <div className="flex items-center justify-between p-3 border-b border-border">
                <div className="flex items-center gap-1.5">
                  <span className="font-serif font-semibold text-sm">Bildirimler & Hatırlatmalar</span>
                  {unreadCount > 0 && (
                    <span className="bg-[hsl(var(--accent-tag))/0.15] text-[hsl(var(--accent-tag))] font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                      {unreadCount} yeni
                    </span>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllAsRead}
                    className="text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCheck className="w-3 h-3" /> Tümünü oku
                  </button>
                )}
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-border/40">
                {sortedReminders.length === 0 ? (
                  <div className="py-8 text-center text-xs text-muted-foreground italic">
                    Henüz kayıtlı bir hatırlatma yok
                  </div>
                ) : (
                  sortedReminders.slice(0, 10).map((r) => {
                    const targetTime = new Date(r.targetIso).getTime();
                    const isPast = Date.now() >= targetTime;
                    return (
                      <div
                        key={r.id}
                        onClick={() => {
                          markAsRead(r.id);
                          navigate(r.noteId ? `/note/${r.noteId}` : `/day/${r.date}`);
                        }}
                        className={`p-3 cursor-pointer transition-colors flex items-start gap-2.5 ${
                          !r.read && isPast
                            ? "bg-accent/40 hover:bg-accent/60"
                            : "hover:bg-muted/40"
                        }`}
                      >
                        <div
                          className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                            !r.read && isPast
                              ? "bg-[hsl(var(--accent-tag))]"
                              : "bg-transparent"
                          }`}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-medium text-foreground font-serif leading-snug">
                            {r.text}
                          </div>
                          <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-1 font-mono">
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              {r.date}
                            </span>
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {new Date(r.targetIso).toLocaleTimeString("tr-TR", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Theme Toggle Button */}
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer rounded-lg"
            onClick={toggle}
            title="Açık / Koyu Tema"
          >
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </Button>

          {/* User Account / Profile Dropdown Menu (Kişisel Menü - Header üzerinde sağda) */}
          {u && u.user_id && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-1.5 p-1 rounded-full hover:ring-2 hover:ring-primary/40 transition-all cursor-pointer select-none"
                  data-testid="header-user-btn"
                  title={u.name || u.email}
                >
                  <Avatar className="h-7 w-7 ring-1 ring-border shadow-2xs">
                    {u.picture && <AvatarImage src={u.picture} alt={u.name || ""} />}
                    <AvatarFallback className="text-[10px] font-mono bg-primary/10 text-primary font-bold">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 bg-popover border-border shadow-xl mt-1">
                <DropdownMenuLabel className="font-mono text-xs">
                  <div className="truncate font-semibold">{u.name}</div>
                  <div className="text-muted-foreground truncate font-normal text-[11px]">{u.email}</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />

                <DropdownMenuItem
                  onClick={() => navigate("/settings")}
                  data-testid="header-settings-item"
                  className="cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 mr-2 text-muted-foreground" strokeWidth={1.5} /> Ayarlar
                </DropdownMenuItem>

                <DropdownMenuSeparator />

                <DropdownMenuItem
                  onClick={logout}
                  data-testid="header-logout-item"
                  className="cursor-pointer text-destructive focus:text-destructive"
                >
                  <LogOut className="w-3.5 h-3.5 mr-2" strokeWidth={1.5} /> Çıkış yap
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </header>

      {/* 2. SOL BAR: SADECE ICON MENU (w-16 on lg+ screens) */}
      <aside
        className="hidden lg:flex fixed left-0 top-0 bottom-0 w-16 bg-card border-r border-border flex-col items-center justify-between py-3 z-40 select-none"
        data-testid="desktop-icon-menubar"
      >
        {/* Top: + Yeni Not Ekle Icon Button */}
        <div className="flex flex-col items-center gap-3 w-full">
          <Link
            to="/new"
            className="w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shadow-sm hover:scale-105 active:scale-95 transition-all group relative cursor-pointer"
            data-testid="menubar-new-note-btn"
            title="Yeni Not Ekle"
          >
            <Plus className="w-5 h-5 group-hover:rotate-90 transition-transform duration-200" />
            <span className="absolute left-14 px-2.5 py-1 bg-popover text-popover-foreground text-xs font-semibold rounded-md shadow-md border border-border pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity z-50 whitespace-nowrap">
              Yeni Not Ekle
            </span>
          </Link>

          <div className="w-8 h-[1px] bg-border/80" />

          {/* Navigation Icon Menu */}
          <nav className="flex flex-col items-center gap-1.5 w-full px-2" aria-label="Ana gezinme">
            {primaryNav.map(railLink)}
            {groups.map((g) => {
              const Icon = g.icon;
              const active = g.items.some((i) => i.testId !== "nav-work-today" && isActive(i));
              return (
                <DropdownMenu key={g.testId}>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      data-testid={g.testId}
                      title={g.label}
                      aria-label={g.label}
                      className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all relative cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        active ? "bg-primary/15 text-primary border border-primary/25" : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
                      }`}
                    >
                      {active && <span className="absolute -left-2 top-1/2 -translate-y-1/2 w-1 h-4 bg-primary rounded-r-full" />}
                      <Icon className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="right" align="start" className="w-52">
                    <DropdownMenuLabel className="text-[11px] uppercase tracking-wider text-muted-foreground">{g.label}</DropdownMenuLabel>
                    {g.items.map((i) => {
                      const II = i.icon;
                      return (
                        <DropdownMenuItem key={i.testId} onClick={() => navigate(i.path)} data-testid={i.testId} className={`cursor-pointer ${isActive(i) ? "text-primary font-semibold" : ""}`}>
                          <II className="w-4 h-4 mr-2" strokeWidth={1.75} /> {i.label}
                        </DropdownMenuItem>
                      );
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              );
            })}
          </nav>
        </div>

        {/* Bottom: Settings Icon */}
        <div className="flex flex-col items-center gap-2 w-full px-2">
          <Link
            to="/settings"
            data-testid="menubar-settings-btn"
            title="Ayarlar"
            className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all group relative cursor-pointer ${
              location.pathname === "/settings"
                ? "bg-primary/15 text-primary border border-primary/25 shadow-2xs font-semibold"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
            }`}
          >
            {location.pathname === "/settings" && (
              <span className="absolute -left-2 top-1/2 -translate-y-1/2 w-1 h-4 bg-primary rounded-r-full" />
            )}
            <Settings className="w-4 h-4" strokeWidth={1.75} />
            <span className="absolute left-14 px-2.5 py-1 bg-popover text-popover-foreground text-xs font-medium rounded-md shadow-md border border-border pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity z-50 whitespace-nowrap">
              Ayarlar
            </span>
          </Link>
        </div>
      </aside>

      {/* 3. MOBILE DRAWER SHEET */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-background/80 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />

          <div className="relative flex flex-col w-72 max-w-full bg-card border-r border-border p-4 shadow-2xl z-10 animate-in slide-in-from-left duration-200">
            <div className="flex items-center justify-between pb-4 border-b border-border/80 mb-4">
              <Link
                to="/"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2"
              >
                <div className="w-7 h-7 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                  <Feather className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <span className="font-serif text-lg font-bold text-foreground">Inkwell</span>
              </Link>

              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8"
                onClick={() => setMobileMenuOpen(false)}
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            {activeSpaces.length > 0 && (
              <div className="mb-3 rounded-lg border border-border/80 bg-secondary/30 p-2">
                <div className="flex items-center justify-between px-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <span>Çalışma Alanı</span>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate("/settings?tab=spaces");
                    }}
                    className="text-primary hover:underline normal-case font-medium cursor-pointer"
                  >
                    Yönet
                  </button>
                </div>
                <select
                  value={selectedSpaceId || ""}
                  onChange={(e) => chooseSpace(e.target.value)}
                  aria-label="Aktif çalışma alanı"
                  className="w-full h-8 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground outline-none"
                >
                  <option value={ALL_SPACES_ID}>Tüm çalışma alanları ({totalObjects})</option>
                  {activeSpaces.map((s) => (
                    <option key={s.space_id} value={s.space_id}>
                      {s.name} ({s.object_count})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="mb-4">
              <Link
                to="/new"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-primary text-primary-foreground font-semibold text-xs rounded-lg shadow-sm hover:opacity-95 transition-opacity"
              >
                <Plus className="w-4 h-4" />
                <span>Yeni Not Ekle</span>
              </Link>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1">
              {[{ label: "", items: primaryNav }, ...groups.map((g) => ({ label: g.label, items: g.items }))].map((sec, si) => (
                <div key={si} className="space-y-1">
                  {sec.label && <div className="px-3 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{sec.label}</div>}
                  {sec.items.map((item) => {
                    const Icon = item.icon;
                    const active = isActive(item);
                    return (
                      <Link
                        key={item.testId}
                        to={item.path}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                          active ? "bg-primary/10 text-primary font-semibold border border-primary/20" : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                        }`}
                      >
                        <Icon className="w-4 h-4" strokeWidth={1.75} />
                        <span className="flex-1">{item.label}</span>
                        {!!item.badge && <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white">{item.badge}</span>}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-border/80 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigate("/settings");
                }}
                className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground p-1"
              >
                <Settings className="w-4 h-4" />
                <span>Ayarlar</span>
              </button>

              <button
                type="button"
                onClick={logout}
                className="flex items-center gap-1.5 text-xs text-destructive hover:opacity-80 p-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Çıkış</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal Dialog */}
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </>
  );
}
