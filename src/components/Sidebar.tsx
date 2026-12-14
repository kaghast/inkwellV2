import React, { useState, useEffect, useCallback } from "react";
import {
  Hash,
  Users,
  MapPin,
  Sparkles,
  MessageSquareQuote,
  Folder,
  FolderPlus,
  Pencil,
  Trash2,
  Check,
  X,
  Search,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Plus,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import api, { formatApiError } from "@/lib/api";
import { toast } from "sonner";
import type { Tag, Person, LocationItem, ItemGroup, StickerItem, PhraseItem } from "@/types";
import LocationPicker from "@/components/LocationPicker";
import ItemSettingsDialog, { type SidebarItemRef } from "@/components/sidebar/ItemSettingsDialog";
import SidebarItemRow, { type SidebarRowItem } from "@/components/sidebar/SidebarItemRow";
import { fetchItemCounts, type ItemNoteCounts } from "@/lib/sidebarItems";
import TagSettingsDialog from "@/components/TagSettingsDialog";

export type SidebarTab = "tags" | "people" | "locations" | "stickers" | "phrases";

// Popular Emojis quick palette
const QUICK_EMOJIS = [
  "⭐", "🔥", "🚀", "❤️", "🎉", "💡", "☕", "📌", "✅", "⚠️",
  "🎯", "📝", "🏆", "👍", "🧠", "⚡", "🔔", "💎", "📅", "🏷️",
  "🌟", "✨", "🎨", "💼", "📚", "🌍", "✈️", "🍕", "🎵", "💰"
];

const EMPTY_TEXT: Record<SidebarTab, string> = {
  tags: "Henüz etiket eklenmemiş (#etiket)",
  people: "Henüz kişi eklenmemiş (@kişi)",
  locations: "Henüz kayıtlı konum yok",
  stickers: "Henüz emoji eklenmemiş",
  phrases: "Henüz cümle eklenmemiş",
};

interface SidebarProps {
  tags: Tag[];
  people: Person[];
  locations: LocationItem[];
  stickers?: StickerItem[];
  phrases?: PhraseItem[];
  groups: ItemGroup[];
  onChange?: () => void;
  defaultTab?: SidebarTab;
  onNavigate?: () => void;
  categories?: any[];
}

export default function Sidebar({
  tags = [],
  people = [],
  locations = [],
  stickers: initialStickers,
  phrases: initialPhrases,
  groups = [],
  onChange,
  defaultTab = "tags",
  onNavigate,
}: SidebarProps) {
  const [activeTab, setActiveTab] = useState<SidebarTab>(defaultTab);
  const [filterQuery, setFilterQuery] = useState("");

  // Internal state for stickers & phrases if not passed directly
  const [stickersList, setStickersList] = useState<StickerItem[]>(initialStickers || []);
  const [phrasesList, setPhrasesList] = useState<PhraseItem[]>(initialPhrases || []);

  // Group collapsed states
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editGroupName, setEditGroupName] = useState("");
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupColor, setNewGroupColor] = useState("#6366f1");

  // Drag-over styling state
  const [dragOverGroupId, setDragOverGroupId] = useState<string | "ungrouped" | null>(null);
  // Reordering groups by dragging their header
  const [draggingGroupId, setDraggingGroupId] = useState<string | null>(null);
  const [groupDropTarget, setGroupDropTarget] = useState<{ id: string; after: boolean } | null>(null);
  const [groupOrder, setGroupOrder] = useState<Record<string, string[]>>({});
  // Fresh groups from the server already carry the saved order
  useEffect(() => setGroupOrder({}), [groups]);

  // New Sticker Modal State
  const [stickerModalOpen, setStickerModalOpen] = useState(false);
  const [newStickerName, setNewStickerName] = useState("");
  const [newStickerContent, setNewStickerContent] = useState("⭐");
  const [newStickerType, setNewStickerType] = useState<"emoji" | "icon" | "sticker">("emoji");
  const [newStickerGroupId, setNewStickerGroupId] = useState<string | null>(null);
  const [isSavingSticker, setIsSavingSticker] = useState(false);

  // New Phrase Modal State
  const [phraseModalOpen, setPhraseModalOpen] = useState(false);
  const [newPhraseName, setNewPhraseName] = useState("");
  const [newPhraseText, setNewPhraseText] = useState("");
  const [newPhraseGroupId, setNewPhraseGroupId] = useState<string | null>(null);
  const [isSavingPhrase, setIsSavingPhrase] = useState(false);

  // Location Picker Modal for adding location
  const [locPickerOpen, setLocPickerOpen] = useState(false);

  const [settingsItem, setSettingsItem] = useState<SidebarItemRef | null>(null);

  // Notes per tag, person and place; read again whenever the page reloads its lists
  const [counts, setCounts] = useState<ItemNoteCounts | null>(null);
  useEffect(() => {
    let live = true;
    fetchItemCounts()
      .then((c) => live && setCounts(c))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [tags, people, locations]);

  // Tag Settings Modal state (edit/delete/type/custom field, or create new tag)
  const [tagSettingsOpen, setTagSettingsOpen] = useState(false);
  const [activeSettingsTag, setActiveSettingsTag] = useState<Tag | null>(null);

  // Fetch stickers and phrases from backend
  const fetchStickersAndPhrases = useCallback(async () => {
    try {
      const [stkRes, phrRes] = await Promise.all([
        api.get<StickerItem[]>("/stickers"),
        api.get<PhraseItem[]>("/phrases"),
      ]);
      setStickersList(Array.isArray(stkRes.data) ? stkRes.data : []);
      setPhrasesList(Array.isArray(phrRes.data) ? phrRes.data : []);
    } catch (e) {
      console.warn("Could not load stickers/phrases:", e);
    }
  }, []);

  useEffect(() => {
    if (initialStickers) setStickersList(initialStickers);
    if (initialPhrases) setPhrasesList(initialPhrases);
    if (!initialStickers || !initialPhrases) {
      fetchStickersAndPhrases();
    }
  }, [initialStickers, initialPhrases, fetchStickersAndPhrases]);

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  // Group actions
  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    try {
      await api.post("/groups", {
        name: newGroupName.trim(),
        type: activeTab,
        color: newGroupColor,
      });
      setNewGroupName("");
      setIsCreatingGroup(false);
      toast.success("Grup oluşturuldu");
      onChange?.();
    } catch (err: any) {
      toast.error(formatApiError(err) || "Grup oluşturulamadı");
    }
  };

  const handleUpdateGroupName = async (groupId: string) => {
    if (!editGroupName.trim()) {
      setEditingGroupId(null);
      return;
    }
    try {
      await api.put(`/groups/${groupId}`, { name: editGroupName.trim() });
      setEditingGroupId(null);
      toast.success("Grup adı güncellendi");
      onChange?.();
    } catch (err: any) {
      toast.error(formatApiError(err) || "Grup güncellenemedi");
    }
  };

  const handleDeleteGroup = async (groupId: string, groupName: string) => {
    if (!window.confirm(`"${groupName}" grubu silinsin mi? (Gruptaki öğeler serbest kalacaktır)`)) return;
    try {
      await api.delete(`/groups/${groupId}`);
      toast.success("Grup silindi, öğeler serbest bırakıldı");
      onChange?.();
    } catch (err: any) {
      toast.error(formatApiError(err) || "Grup silinemedi");
    }
  };

  // Direct move handler
  const handleMoveItemToGroup = async (itemId: string, itemType: string, targetGroupId: string | null) => {
    try {
      const typeMap: Record<string, string> = {
        tag: "tags",
        person: "people",
        location: "locations",
        sticker: "stickers",
        phrase: "phrases",
      };
      const apiType = typeMap[itemType] || activeTab;

      await api.patch("/groups/assign", {
        type: apiType,
        item_id: itemId,
        group_id: targetGroupId,
      });

      toast.success(targetGroupId ? "Öğe gruba taşındı" : "Öğe serbest bırakıldı");
      onChange?.();
      fetchStickersAndPhrases();
    } catch (err: any) {
      toast.error(formatApiError(err) || "Taşıma başarısız oldu");
    }
  };

  // Drag and drop drop handler
  const handleDropItem = async (e: React.DragEvent, targetGroupId: string | null) => {
    e.preventDefault();
    setDragOverGroupId(null);
    try {
      const rawData = e.dataTransfer.getData("application/json");
      if (!rawData) return;
      const data = JSON.parse(rawData);
      const { itemId, filterType } = data;

      if (!itemId) return;
      await handleMoveItemToGroup(itemId, filterType, targetGroupId);
    } catch (err: any) {
      toast.error(formatApiError(err) || "Taşıma başarısız oldu");
    }
  };

  // Stickers actions
  const handleCreateSticker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStickerName.trim() || !newStickerContent.trim()) {
      toast.error("İsim ve emoji/sticker içeriği zorunludur");
      return;
    }
    setIsSavingSticker(true);
    try {
      await api.post("/stickers", {
        name: newStickerName.trim(),
        content: newStickerContent.trim(),
        type: newStickerType,
        group_id: newStickerGroupId,
      });
      setNewStickerName("");
      setNewStickerContent("⭐");
      setStickerModalOpen(false);
      toast.success("Sticker / Emoji eklendi");
      fetchStickersAndPhrases();
      onChange?.();
    } catch (err: any) {
      toast.error(formatApiError(err) || "Sticker eklenemedi");
    } finally {
      setIsSavingSticker(false);
    }
  };

  // Phrases actions
  const handleCreatePhrase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPhraseName.trim() || !newPhraseText.trim()) {
      toast.error("Anahtar sözcük ve cümle metni zorunludur");
      return;
    }
    if (newPhraseText.trim().length > 120) {
      toast.error("Cümle metni en fazla 120 karakter olabilir");
      return;
    }
    setIsSavingPhrase(true);
    try {
      await api.post("/phrases", {
        name: newPhraseName.trim(),
        phrase: newPhraseText.trim(),
        group_id: newPhraseGroupId,
      });
      setNewPhraseName("");
      setNewPhraseText("");
      setPhraseModalOpen(false);
      toast.success("Cümle / Şablon eklendi");
      fetchStickersAndPhrases();
      onChange?.();
    } catch (err: any) {
      toast.error(formatApiError(err) || "Cümle eklenemedi");
    } finally {
      setIsSavingPhrase(false);
    }
  };

  // Items of the open tab. Archived ones leave the list, but a search finds them.
  const q = filterQuery.toLowerCase().trim();
  const items: SidebarRowItem[] =
    activeTab === "tags"
      ? tags.map((t) => ({ kind: "tag", id: t.tag_id, name: t.name, groupId: t.group_id, archived: t.archived, tag: t, noteCount: counts ? counts.tags[t.name.toLowerCase()] || 0 : undefined }))
      : activeTab === "people"
      ? people.map((p) => ({ kind: "person", id: p.person_id, name: p.name, groupId: p.group_id, archived: p.archived, noteCount: counts ? counts.people[p.name.toLowerCase()] || 0 : undefined }))
      : activeTab === "locations"
      ? locations.map((l) => ({ kind: "location", id: l.location_id, name: l.name, groupId: l.group_id, archived: l.archived, noteCount: counts ? counts.locations[l.location_id] || 0 : undefined }))
      : activeTab === "stickers"
      ? stickersList.map((s) => ({ kind: "sticker", id: s.sticker_id, name: s.name, detail: s.content, groupId: s.group_id, archived: s.archived }))
      : phrasesList.map((p) => ({ kind: "phrase", id: p.phrase_id, name: p.name, detail: p.phrase, groupId: p.group_id, archived: p.archived }));
  const matching = items.filter((i) => !q || i.name.toLowerCase().includes(q) || (i.detail || "").toLowerCase().includes(q));
  const visibleItems = matching.filter((i) => !i.archived);
  const archivedMatches = q ? matching.filter((i) => i.archived) : [];

  const openSettings = (item: SidebarRowItem) => {
    if (item.kind === "tag") {
      setActiveSettingsTag(item.tag || null);
      setTagSettingsOpen(true);
    } else {
      setSettingsItem({ ...item, kind: item.kind });
    }
  };
  const renderRow = (item: SidebarRowItem) => <SidebarItemRow key={item.id} item={item} onOpenSettings={() => openSettings(item)} />;
  const refresh = () => {
    onChange?.();
    fetchStickersAndPhrases();
  };

  // Current tab's groups
  const tabGroups = groups.filter((g) => g.type === activeTab);
  const localOrder = groupOrder[activeTab];
  const currentGroups = localOrder
    ? [...tabGroups].sort((a, b) => {
        const ia = localOrder.indexOf(a.group_id);
        const ib = localOrder.indexOf(b.group_id);
        return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib);
      })
    : tabGroups;

  // Items whose group is gone are shown as ungrouped
  const ungroupedItems = visibleItems.filter((i) => !i.groupId || !currentGroups.some((g) => g.group_id === i.groupId));

  /** Moves a group before or after another and saves the new order. */
  const moveGroup = async (dragId: string, targetId: string, after: boolean) => {
    if (dragId === targetId) return;
    const ids = currentGroups.map((g) => g.group_id).filter((x) => x !== dragId);
    const at = ids.indexOf(targetId);
    if (at < 0) return;
    ids.splice(after ? at + 1 : at, 0, dragId);
    if (ids.join() === currentGroups.map((g) => g.group_id).join()) return;
    const tab = activeTab;
    setGroupOrder((prev) => ({ ...prev, [tab]: ids }));
    try {
      await api.put("/groups/order", { ids });
      onChange?.();
    } catch (err: any) {
      setGroupOrder((prev) => {
        const next = { ...prev };
        delete next[tab];
        return next;
      });
      toast.error(formatApiError(err) || "Sıralama kaydedilemedi");
    }
  };

  return (
    <aside className="w-full h-full flex flex-col p-3 select-none overflow-hidden" data-testid="sidebar-component">
      {/* 5-Tab Header Switcher (icons only; names in tooltips): Etiketler, Kişiler, Konumlar, Sticker/Emoji, Cümleler */}
      <div className="grid grid-cols-5 p-1 bg-muted/60 rounded-md border border-border/60 mb-2 shrink-0 gap-0.5">
        {/* Tab 1: Tags */}
        <button
          type="button"
          onClick={() => {
            setActiveTab("tags");
            setFilterQuery("");
            setIsCreatingGroup(false);
          }}
          data-testid="sidebar-tab-tags"
          className={`flex items-center justify-center h-7 rounded transition-all cursor-pointer ${
            activeTab === "tags"
              ? "bg-card text-foreground shadow-2xs font-semibold"
              : "text-muted-foreground hover:text-foreground"
          }`}
          title="Etiketler (#)"
          aria-label="Etiketler (#)"
        >
          <Hash className="w-4 h-4 text-sky-500 shrink-0" />
        </button>

        {/* Tab 2: People */}
        <button
          type="button"
          onClick={() => {
            setActiveTab("people");
            setFilterQuery("");
            setIsCreatingGroup(false);
          }}
          data-testid="sidebar-tab-people"
          className={`flex items-center justify-center h-7 rounded transition-all cursor-pointer ${
            activeTab === "people"
              ? "bg-card text-foreground shadow-2xs font-semibold"
              : "text-muted-foreground hover:text-foreground"
          }`}
          title="Kişiler (@)"
          aria-label="Kişiler (@)"
        >
          <Users className="w-4 h-4 text-emerald-500 shrink-0" />
        </button>

        {/* Tab 3: Locations */}
        <button
          type="button"
          onClick={() => {
            setActiveTab("locations");
            setFilterQuery("");
            setIsCreatingGroup(false);
          }}
          data-testid="sidebar-tab-locations"
          className={`flex items-center justify-center h-7 rounded transition-all cursor-pointer ${
            activeTab === "locations"
              ? "bg-card text-foreground shadow-2xs font-semibold"
              : "text-muted-foreground hover:text-foreground"
          }`}
          title="Konumlar (📍)"
          aria-label="Konumlar (📍)"
        >
          <MapPin className="w-4 h-4 text-rose-500 shrink-0" />
        </button>

        {/* Tab 4: Stickers & Emojis */}
        <button
          type="button"
          onClick={() => {
            setActiveTab("stickers");
            setFilterQuery("");
            setIsCreatingGroup(false);
          }}
          data-testid="sidebar-tab-stickers"
          className={`flex items-center justify-center h-7 rounded transition-all cursor-pointer ${
            activeTab === "stickers"
              ? "bg-card text-foreground shadow-2xs font-semibold"
              : "text-muted-foreground hover:text-foreground"
          }`}
          title="Sticker, İkon ve Emojiler"
          aria-label="Sticker, İkon ve Emojiler"
        >
          <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
        </button>

        {/* Tab 5: Keywords & Phrases */}
        <button
          type="button"
          onClick={() => {
            setActiveTab("phrases");
            setFilterQuery("");
            setIsCreatingGroup(false);
          }}
          data-testid="sidebar-tab-phrases"
          className={`flex items-center justify-center h-7 rounded transition-all cursor-pointer ${
            activeTab === "phrases"
              ? "bg-card text-foreground shadow-2xs font-semibold"
              : "text-muted-foreground hover:text-foreground"
          }`}
          title="Anahtar Sözcükler & Cümleler (Maks 120 Karakter)"
          aria-label="Anahtar Sözcükler & Cümleler (Maks 120 Karakter)"
        >
          <MessageSquareQuote className="w-4 h-4 text-violet-500 shrink-0" />
        </button>
      </div>

      {/* In-tab Quick Search Filter, Add Item & Add Group Buttons */}
      <div className="flex items-center gap-1 mb-2 shrink-0">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder={
              activeTab === "tags"
                ? "Etiketlerde ara…"
                : activeTab === "people"
                ? "Kişilerde ara…"
                : activeTab === "locations"
                ? "Konumlarda ara…"
                : activeTab === "stickers"
                ? "Emoji / Sticker ara…"
                : "Cümle / Sözcük ara…"
            }
            className="w-full bg-muted/40 hover:bg-muted/60 focus:bg-background border border-border/70 rounded-md pl-7 pr-6 py-1 text-xs text-foreground placeholder:text-muted-foreground/70 outline-none focus:ring-1 focus:ring-primary transition-all"
          />
          {filterQuery && (
            <button
              type="button"
              onClick={() => setFilterQuery("")}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Add Item Button (Tags, Stickers, Phrases, Locations) */}
        {activeTab === "tags" && (
          <button
            type="button"
            onClick={() => {
              setActiveSettingsTag(null);
              setTagSettingsOpen(true);
            }}
            className="p-1 rounded-md border border-border/70 bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
            title="Yeni Etiket Ekle"
            data-testid="sidebar-add-tag-btn"
          >
            <Plus className="w-3.5 h-3.5 text-sky-500" />
          </button>
        )}

        {activeTab === "stickers" && (
          <button
            type="button"
            onClick={() => setStickerModalOpen(true)}
            className="p-1 rounded-md border border-border/70 bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
            title="Yeni Sticker / Emoji Ekle"
          >
            <Plus className="w-3.5 h-3.5 text-amber-500" />
          </button>
        )}

        {activeTab === "phrases" && (
          <button
            type="button"
            onClick={() => setPhraseModalOpen(true)}
            className="p-1 rounded-md border border-border/70 bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
            title="Yeni Cümle / Şablon Ekle"
          >
            <Plus className="w-3.5 h-3.5 text-violet-500" />
          </button>
        )}

        {activeTab === "locations" && (
          <button
            type="button"
            onClick={() => setLocPickerOpen(true)}
            className="p-1 rounded-md border border-border/70 bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
            title="Yeni Konum Ekle"
          >
            <Plus className="w-3.5 h-3.5 text-rose-500" />
          </button>
        )}

        {/* Add Group Button */}
        <button
          type="button"
          onClick={() => {
            setIsCreatingGroup(!isCreatingGroup);
          }}
          className={`p-1 rounded-md border text-xs flex items-center gap-1 cursor-pointer transition-colors ${
            isCreatingGroup
              ? "bg-primary text-primary-foreground border-primary"
              : "bg-muted/50 border-border/70 text-muted-foreground hover:text-foreground hover:bg-muted"
          }`}
          title="Yeni Grup Ekle"
        >
          <FolderPlus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* New Group Inline Form */}
      {isCreatingGroup && (
        <form
          onSubmit={handleCreateGroup}
          className="mb-2 p-2 bg-muted/70 rounded-md border border-border/80 text-xs space-y-1.5 shrink-0 animate-in fade-in duration-150"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-foreground">
            <span className="flex items-center gap-1 font-semibold">
              <Folder className="w-3.5 h-3.5 text-primary" /> Yeni Grup ({
                activeTab === "tags"
                  ? "Etiketler"
                  : activeTab === "people"
                  ? "Kişiler"
                  : activeTab === "locations"
                  ? "Konumlar"
                  : activeTab === "stickers"
                  ? "Sticker / Emoji"
                  : "Cümleler"
              })
            </span>
            <button
              type="button"
              onClick={() => setIsCreatingGroup(false)}
              className="text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="Grup adı (örn. Favoriler, İş)..."
              autoFocus
              className="flex-1 bg-background border border-border/80 rounded px-2 py-1 text-xs text-foreground outline-none focus:ring-1 focus:ring-primary"
            />
            <input
              type="color"
              value={newGroupColor}
              onChange={(e) => setNewGroupColor(e.target.value)}
              title="Grup Rengi"
              className="w-6 h-6 rounded border border-border cursor-pointer bg-transparent p-0"
            />
            <button
              type="submit"
              className="bg-primary text-primary-foreground px-2 py-1 rounded font-medium text-xs hover:opacity-90 cursor-pointer"
            >
              Ekle
            </button>
          </div>
        </form>
      )}

      {/* Tab Content Panel with Groups and Drag-and-Drop */}
      <div className="flex-1 overflow-y-auto min-h-0 space-y-1.5 pr-1">
        {/* Render Groups for current tab */}
        {currentGroups.map((group) => {
          const isCollapsed = collapsedGroups[group.group_id] ?? false;
          const isEditing = editingGroupId === group.group_id;
          const isDragOver = dragOverGroupId === group.group_id;

          // Filter items belonging to this group
          const groupItems = visibleItems.filter((i) => i.groupId === group.group_id);
          const count = groupItems.length;

          return (
            <div
              key={group.group_id}
              data-testid={`sidebar-group-${group.group_id}`}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (draggingGroupId) {
                  const r = e.currentTarget.getBoundingClientRect();
                  const after = e.clientY > r.top + r.height / 2;
                  if (groupDropTarget?.id !== group.group_id || groupDropTarget.after !== after) setGroupDropTarget({ id: group.group_id, after });
                  return;
                }
                setDragOverGroupId(group.group_id);
              }}
              onDragLeave={() => setDragOverGroupId(null)}
              onDrop={(e) => {
                if (draggingGroupId) {
                  e.preventDefault();
                  const r = e.currentTarget.getBoundingClientRect();
                  const after = e.clientY > r.top + r.height / 2;
                  const dragId = draggingGroupId;
                  setDraggingGroupId(null);
                  setGroupDropTarget(null);
                  moveGroup(dragId, group.group_id, after);
                  return;
                }
                handleDropItem(e, group.group_id);
              }}
              className={`relative rounded-lg border transition-all duration-150 overflow-hidden ${
                draggingGroupId === group.group_id
                  ? "opacity-40 border-dashed border-border"
                  : isDragOver
                  ? "border-primary bg-primary/10 ring-2 ring-primary/30"
                  : "border-border/60 bg-card/50 hover:border-border"
              }`}
            >
              {groupDropTarget?.id === group.group_id && draggingGroupId && draggingGroupId !== group.group_id && (
                <div
                  className={`pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-primary ${groupDropTarget.after ? "bottom-0" : "top-0"}`}
                  data-testid="sidebar-group-drop-line"
                />
              )}
              {/* Group Header */}
              <div
                className="group/header flex items-center justify-between px-2.5 py-1.5 bg-muted/40 hover:bg-muted/70 cursor-pointer text-xs font-medium"
                draggable={!isEditing}
                onDragStart={(e) => {
                  e.stopPropagation();
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("application/x-inkwell-group", group.group_id);
                  setDraggingGroupId(group.group_id);
                }}
                onDragEnd={() => {
                  setDraggingGroupId(null);
                  setGroupDropTarget(null);
                }}
                data-testid={`sidebar-group-header-${group.group_id}`}
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleUpdateGroupName(group.group_id);
                    }}
                    className="flex items-center gap-1 flex-1 mr-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="text"
                      value={editGroupName}
                      onChange={(e) => setEditGroupName(e.target.value)}
                      autoFocus
                      className="flex-1 bg-background border border-primary rounded px-1.5 py-0.5 text-xs text-foreground outline-none"
                    />
                    <button type="submit" className="text-emerald-600 hover:text-emerald-700 p-0.5 cursor-pointer">
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingGroupId(null)}
                      className="text-muted-foreground hover:text-foreground p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                ) : (
                  <div
                    onClick={() => toggleGroup(group.group_id)}
                    className="flex items-center gap-1.5 min-w-0 flex-1 truncate"
                  >
                    <GripVertical
                      className="w-3 h-3 -ml-1 text-muted-foreground/40 group-hover/header:text-muted-foreground shrink-0 cursor-grab"
                      aria-label="Sürükleyerek sırala"
                    />
                    {isCollapsed ? (
                      <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    )}
                    <Folder
                      className="w-3.5 h-3.5 shrink-0"
                      style={group.color ? { color: group.color } : { color: "hsl(var(--primary))" }}
                    />
                    <span className="truncate text-foreground font-semibold">{group.name}</span>
                    <span className="text-[10px] font-mono text-muted-foreground">({count})</span>
                  </div>
                )}

                {!isEditing && (
                  <div className="opacity-0 group-hover/header:opacity-100 flex items-center gap-1 shrink-0 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingGroupId(group.group_id);
                        setEditGroupName(group.name);
                      }}
                      className="text-muted-foreground hover:text-foreground p-1 rounded hover:bg-background/80 cursor-pointer"
                      title="Grup Adını Güncelle"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteGroup(group.group_id, group.name);
                      }}
                      className="text-muted-foreground hover:text-destructive p-1 rounded hover:bg-background/80 cursor-pointer"
                      title="Grup Sil (Öğeleri serbest bırak)"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>

              {/* Group Body */}
              {!isCollapsed && (
                <div className="p-1 pl-2 space-y-0.5 min-h-[28px]">
                  {count === 0 ? (
                    <div className="py-2 text-center text-[11px] text-muted-foreground/60 italic border border-dashed border-border/40 rounded">
                      Öğeleri buraya sürükleyin
                    </div>
                  ) : (
                    groupItems.map(renderRow)
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Ungrouped (Serbest) items container */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            setDragOverGroupId("ungrouped");
          }}
          onDragLeave={() => setDragOverGroupId(null)}
          onDrop={(e) => handleDropItem(e, null)}
          className={`rounded-lg border transition-all duration-150 p-1 ${
            dragOverGroupId === "ungrouped"
              ? "border-primary/80 bg-primary/5 ring-1 ring-primary/20"
              : "border-transparent"
          }`}
        >
          {currentGroups.length > 0 && (
            <div className="px-2 py-1 text-[11px] font-semibold text-muted-foreground/80 flex items-center justify-between">
              <span>Grupsuz Öğeler</span>
              <span className="text-[10px] text-muted-foreground/60 italic">Sürükle bırak yapılabilir</span>
            </div>
          )}

          {ungroupedItems.length > 0 ? (
            ungroupedItems.map(renderRow)
          ) : currentGroups.length === 0 && archivedMatches.length === 0 ? (
            <div className="space-y-2 py-8 text-center text-xs italic text-muted-foreground/70">
              <p>{q ? "Eşleşen öğe bulunamadı." : EMPTY_TEXT[activeTab]}</p>
              {!q && (activeTab === "stickers" || activeTab === "phrases") && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => (activeTab === "stickers" ? setStickerModalOpen(true) : setPhraseModalOpen(true))}
                  className="h-7 gap-1 text-xs not-italic"
                >
                  <Plus className="h-3.5 w-3.5" /> {activeTab === "stickers" ? "Emoji ekle" : "Cümle ekle"}
                </Button>
              )}
            </div>
          ) : null}
        </div>

        {/* Archived items that match the search: they can still be dragged onto a note */}
        {archivedMatches.length > 0 && (
          <div className="p-1" data-testid="sidebar-archived-matches">
            <div className="px-2 py-1 text-[11px] font-semibold text-muted-foreground/80">Arşivden</div>
            {archivedMatches.map(renderRow)}
          </div>
        )}
      </div>

      {/* Tip footer */}
      <div className="pt-2.5 mt-1.5 border-t border-border/50 text-[10px] text-muted-foreground/80 flex items-center justify-between shrink-0">
        <span>Sürükleyip nota bırakabilir veya tıklayabilirsiniz</span>
      </div>

      {/* Add Sticker / Emoji Dialog */}
      <Dialog open={stickerModalOpen} onOpenChange={setStickerModalOpen}>
        <DialogContent className="max-w-md bg-card border-border p-5">
          <DialogHeader>
            <DialogTitle className="font-serif text-base flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Yeni Sticker / İkon / Emoji Ekle</span>
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateSticker} className="space-y-3.5 pt-2">
            <div>
              <label className="text-xs text-muted-foreground block mb-1">Sticker / Emoji Adı</label>
              <Input
                value={newStickerName}
                onChange={(e) => setNewStickerName(e.target.value)}
                placeholder="Örn: Yıldız, Önemli, Kalp, Ateş..."
                autoFocus
                className="text-xs h-8"
              />
            </div>

            <div>
              <label className="text-xs text-muted-foreground block mb-1">Emoji veya Simge İçeriği</label>
              <div className="flex items-center gap-2">
                <Input
                  value={newStickerContent}
                  onChange={(e) => setNewStickerContent(e.target.value)}
                  placeholder="Emoji veya simge girin..."
                  className="text-base h-9 w-24 text-center"
                />
                <div className="text-xs text-muted-foreground flex-1">
                  Seçilen: <span className="text-lg font-mono ml-1">{newStickerContent}</span>
                </div>
              </div>

              {/* Quick Emojis Grid */}
              <div className="mt-2 p-2 bg-muted/40 rounded-lg border border-border/60">
                <div className="text-[10px] text-muted-foreground mb-1.5 font-medium">Hızlı Emoji Seçimi:</div>
                <div className="grid grid-cols-10 gap-1 text-center">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        setNewStickerContent(em);
                        if (!newStickerName) {
                          const nameMap: Record<string, string> = {
                            "⭐": "Yıldız", "🔥": "Ateş", "🚀": "Roket", "❤️": "Kalp", "🎉": "Kutlama",
                            "💡": "Fikir", "☕": "Kahve", "📌": "Önemli", "✅": "Tamamlandı", "⚠️": "Dikkat",
                            "🎯": "Hedef", "📝": "Not", "🏆": "Başarı", "👍": "Onay", "⚡": "Hızlı"
                          };
                          if (nameMap[em]) setNewStickerName(nameMap[em]);
                        }
                      }}
                      className="hover:scale-125 transition-transform p-0.5 text-base cursor-pointer rounded hover:bg-background"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {currentGroups.length > 0 && (
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Grup (Opsiyonel)</label>
                <select
                  value={newStickerGroupId || ""}
                  onChange={(e) => setNewStickerGroupId(e.target.value || null)}
                  className="w-full bg-background border border-border rounded-md px-2 py-1.5 text-xs text-foreground outline-none"
                >
                  <option value="">— Grupsuz (Serbest) —</option>
                  {currentGroups.map((g) => (
                    <option key={g.group_id} value={g.group_id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setStickerModalOpen(false)}>
                İptal
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSavingSticker || !newStickerName.trim() || !newStickerContent.trim()}
                className="bg-primary text-primary-foreground"
              >
                Kaydet & Ekle
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Phrase Dialog */}
      <Dialog open={phraseModalOpen} onOpenChange={setPhraseModalOpen}>
        <DialogContent className="max-w-md bg-card border-border p-5">
          <DialogHeader>
            <DialogTitle className="font-serif text-base flex items-center gap-2">
              <MessageSquareQuote className="w-4 h-4 text-violet-500" />
              <span>Yeni Cümle / Şablon Ekle</span>
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreatePhrase} className="space-y-3 pt-2">
            <div>
              <label className="text-xs text-muted-foreground block mb-1">Anahtar Sözcük / Başlık</label>
              <Input
                value={newPhraseName}
                onChange={(e) => setNewPhraseName(e.target.value)}
                placeholder="Örn: Toplantı Şablonu, Haftalık Hedef, İmza..."
                autoFocus
                className="text-xs h-8"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                <span>Cümle / Metin (Maks. 120 Karakter)</span>
                <span className={`font-mono text-[10px] ${newPhraseText.length > 120 ? "text-destructive font-bold" : ""}`}>
                  {newPhraseText.length} / 120
                </span>
              </div>
              <textarea
                value={newPhraseText}
                onChange={(e) => setNewPhraseText(e.target.value)}
                maxLength={120}
                placeholder="Notlarınıza sık eklediğiniz kısa bir cümle veya şablon metni yazın..."
                className="w-full bg-background border border-border rounded-md p-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-primary h-20 resize-none"
              />
            </div>

            {currentGroups.length > 0 && (
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Grup (Opsiyonel)</label>
                <select
                  value={newPhraseGroupId || ""}
                  onChange={(e) => setNewPhraseGroupId(e.target.value || null)}
                  className="w-full bg-background border border-border rounded-md px-2 py-1.5 text-xs text-foreground outline-none"
                >
                  <option value="">— Grupsuz (Serbest) —</option>
                  {currentGroups.map((g) => (
                    <option key={g.group_id} value={g.group_id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setPhraseModalOpen(false)}>
                İptal
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSavingPhrase || !newPhraseName.trim() || !newPhraseText.trim() || newPhraseText.length > 120}
                className="bg-primary text-primary-foreground"
              >
                Kaydet & Ekle
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Location Picker for adding location */}
      <LocationPicker
        open={locPickerOpen}
        onOpenChange={setLocPickerOpen}
        onSave={async (newLoc) => {
          try {
            await api.post("/locations", newLoc);
            toast.success("Konum eklendi");
            onChange?.();
          } catch (e: any) {
            toast.error(formatApiError(e) || "Konum eklenemedi");
          }
        }}
      />

      {/* Tag Settings Modal (rename, delete, tag type, habit custom field) */}
      <TagSettingsDialog
        open={tagSettingsOpen}
        onOpenChange={setTagSettingsOpen}
        tag={activeSettingsTag}
        groups={groups}
        onSaved={refresh}
        onRemoved={refresh}
      />

      {/* Settings of people, places, emojis and phrases */}
      <ItemSettingsDialog item={settingsItem} groups={groups} onClose={() => setSettingsItem(null)} onChanged={refresh} />
    </aside>
  );
}
