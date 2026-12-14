// Tags, people, places, emojis and phrases of the side bar, handled alike.
import api from "@/lib/api";
import type { GroupType } from "@/types";

export type SidebarItemKind = "tag" | "person" | "location" | "sticker" | "phrase";

export const SIDEBAR_KINDS: Record<SidebarItemKind, { path: GroupType; one: string; many: string; nameLabel: string }> = {
  tag: { path: "tags", one: "Etiket", many: "Etiketler", nameLabel: "Etiket adı" },
  person: { path: "people", one: "Kişi", many: "Kişiler", nameLabel: "Kişi adı" },
  location: { path: "locations", one: "Konum", many: "Konumlar", nameLabel: "Konum adı" },
  sticker: { path: "stickers", one: "Emoji", many: "Emojiler", nameLabel: "Ad" },
  phrase: { path: "phrases", one: "Cümle", many: "Cümleler", nameLabel: "Anahtar sözcük" },
};

export interface ArchivedItem {
  kind: SidebarItemKind;
  id: string;
  name: string;
  detail: string | null;
  space_id: string;
}

export interface ItemNoteCounts {
  tags: Record<string, number>;
  people: Record<string, number>;
  locations: Record<string, number>;
}

export const updateSidebarItem = (kind: SidebarItemKind, id: string, patch: Record<string, unknown>) =>
  api.put(`/${SIDEBAR_KINDS[kind].path}/${id}`, patch).then((r) => r.data);

export const deleteSidebarItem = (kind: SidebarItemKind, id: string) => api.delete(`/${SIDEBAR_KINDS[kind].path}/${id}`);

export const fetchItemCounts = () => api.get<ItemNoteCounts>("/item-counts").then((r) => r.data);

export const fetchArchivedItems = () => api.get<ArchivedItem[]>("/archived-items").then((r) => r.data);
