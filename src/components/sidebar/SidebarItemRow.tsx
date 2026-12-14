import React from "react";
import { Link, useLocation } from "react-router-dom";
import { Archive, Flame, GripVertical, Hash, Library, MapPin, MessageSquareQuote, Settings, Smile, Users } from "lucide-react";
import { toast } from "sonner";
import { useFilter } from "@/contexts/FilterContext";
import { setActiveSidebarDragItem, type SidebarDropItem } from "@/lib/blokContent";
import { SIDEBAR_KINDS, type SidebarItemKind } from "@/lib/sidebarItems";
import { tagPath } from "@/lib/tagCollections";
import { TAG_TYPE_LABELS, normalizeTagCustomField, normalizeTagType } from "@/lib/tagValues";
import type { Tag } from "@/types";

const ICONS = { tag: Hash, person: Users, location: MapPin, sticker: Smile, phrase: MessageSquareQuote };

export interface SidebarRowItem {
  kind: SidebarItemKind;
  id: string;
  name: string;
  /** Emoji of a sticker, text of a phrase. */
  detail?: string;
  groupId?: string | null;
  archived?: boolean;
  /** The whole tag, for its type and value rule. */
  tag?: Tag;
  /** Notes carrying the item; emojis and phrases are plain text and have none. */
  noteCount?: number;
}

function pathOf(item: SidebarRowItem): string | null {
  if (item.tag) return tagPath(item.tag);
  if (item.kind === "person") return `/person/${encodeURIComponent(item.name)}`;
  if (item.kind === "location") return `/location/${item.id}`;
  return null;
}

function dragText({ kind, name, detail }: SidebarRowItem): string {
  if (kind === "tag") return `#${name}`;
  if (kind === "person") return `@${name}`;
  if (kind === "location") return `📍 ${name}`;
  return detail || name;
}

function startDrag(e: React.DragEvent, item: SidebarRowItem) {
  const { kind, id, name, detail } = item;
  const text = dragText(item);
  const tagType = item.tag ? normalizeTagType(item.tag.tag_type) : undefined;
  const customField = tagType ? normalizeTagCustomField(tagType, item.tag?.custom_field) : undefined;
  const drop: SidebarDropItem = {
    type: kind,
    label: kind === "tag" || kind === "person" ? name.replace(/^[#@]/, "").trim().toLowerCase() : name,
    text,
    id,
    ...(item.tag ? { tagType, customField } : {}),
  };
  setActiveSidebarDragItem(drop);
  e.dataTransfer.setData(
    "application/json",
    JSON.stringify({
      type: kind,
      filterType: kind,
      itemId: id,
      name,
      label: name,
      content: detail || name,
      phrase: kind === "phrase" ? detail : undefined,
      sourceGroupId: item.groupId || null,
      location_id: kind === "location" ? id : undefined,
      tag_id: kind === "tag" ? id : undefined,
      tag_type: tagType,
      custom_field: customField,
    })
  );
  e.dataTransfer.setData("text/plain", text);
  e.dataTransfer.effectAllowed = "copyMove";
}

function ItemIcon({ item }: { item: SidebarRowItem }) {
  if (item.kind === "sticker" && item.detail) return <span className="shrink-0 text-sm leading-none">{item.detail}</span>;
  if (item.tag?.tag_type === "habit" || item.tag?.tag_type === "collection") {
    const habit = item.tag.tag_type === "habit";
    const Icon = habit ? Flame : Library;
    return (
      <span title={TAG_TYPE_LABELS[item.tag.tag_type]} className="inline-flex shrink-0">
        <Icon className={`h-3.5 w-3.5 ${habit ? "text-amber-500" : "text-teal-500"}`} />
      </span>
    );
  }
  const Icon = ICONS[item.kind];
  return <Icon className="h-3.5 w-3.5 shrink-0" />;
}

/** One tag, person, place, emoji or phrase: drag it to a note, click to open (or copy), settings on the right. */
export default function SidebarItemRow({ item, onOpenSettings }: { item: SidebarRowItem; onOpenSettings: () => void }) {
  const location = useLocation();
  const { tryAddFilter } = useFilter();
  const to = pathOf(item);
  const isActive = to ? location.pathname === to : false;
  const testId = `${item.kind}-${item.kind === "tag" || item.kind === "person" ? item.name : item.id}`;
  const settingsLabel = `${SIDEBAR_KINDS[item.kind].one} ayarları`;

  const copy = () => {
    const text = item.detail || item.name;
    navigator.clipboard
      .writeText(text)
      .then(() => toast.success(`"${text}" kopyalandı`))
      .catch(() => toast.error("Kopyalanamadı"));
  };

  return (
    <div
      draggable
      onDragStart={(e) => startDrag(e, item)}
      onDragEnd={() => setActiveSidebarDragItem(null)}
      className={`group flex cursor-grab select-none items-center gap-1 rounded-md px-2 py-1.5 text-xs transition-colors active:cursor-grabbing ${
        isActive ? "bg-foreground/10 font-semibold text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
      }`}
      data-testid={`${testId}-row`}
    >
      <GripVertical className="h-3 w-3 shrink-0 text-muted-foreground/30 group-hover:text-muted-foreground" />
      {to ? (
        <Link
          to={to}
          onClick={(e) => {
            const value = item.kind === "location" ? item.id : item.name;
            if (tryAddFilter(item.kind as any, value, e)) e.preventDefault();
          }}
          className="flex min-w-0 flex-1 items-center gap-1.5"
          data-testid={`${testId}-link`}
        >
          <ItemIcon item={item} />
          <span className="truncate">{item.name}</span>
        </Link>
      ) : (
        <button type="button" onClick={copy} title="Kopyalamak için tıkla" className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
          <ItemIcon item={item} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-foreground">{item.name}</span>
            {item.kind === "phrase" && <span className="block truncate text-[10px] leading-tight">{item.detail}</span>}
          </span>
        </button>
      )}

      {item.archived && <Archive className="h-3 w-3 shrink-0 opacity-60" aria-label="Arşivde" />}
      <button
        type="button"
        onClick={onOpenSettings}
        className="shrink-0 rounded p-1 opacity-0 transition-opacity hover:bg-background/80 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-70"
        title={settingsLabel}
        aria-label={`${item.name}: ${settingsLabel}`}
        data-testid={`${testId}-settings`}
      >
        <Settings className="h-3 w-3" />
      </button>
      {item.noteCount !== undefined && (
        <span
          className="min-w-[1.25rem] shrink-0 text-right text-[11px] tabular-nums text-muted-foreground"
          title={`${item.noteCount} not`}
          data-testid={`${testId}-count`}
        >
          {item.noteCount}
        </span>
      )}
    </div>
  );
}
