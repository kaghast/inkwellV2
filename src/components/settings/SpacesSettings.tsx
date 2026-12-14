import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  Archive,
  ArchiveRestore,
  Check,
  ExternalLink,
  Layers,
  Pencil,
  Plus,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ArchivedItemsSettings from "@/components/settings/ArchivedItemsSettings";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { formatApiError } from "@/lib/api";
import { SPACE_COLORS } from "@/lib/activeSpace";
import { wsApi, type Space } from "@/lib/workspaceApi";

export default function SpacesSettings() {
  // scopeSpaceId is null while "Tüm çalışma alanları" is selected: then no space is marked active
  const { spaces, refreshSpaces, scopeSpaceId: activeSpaceId, setActiveSpaceId } = useWorkspace();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState<string>(SPACE_COLORS[0]);
  const [busy, setBusy] = useState(false);
  const [renameId, setRenameId] = useState<string | null>(null);

  useEffect(() => {
    refreshSpaces();
  }, [refreshSpaces]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const created = await wsApi.createSpace({
        name: name.trim(),
        description: description.trim() || undefined,
        color,
      });
      setName("");
      setDescription("");
      setColor(SPACE_COLORS[0]);
      setCreating(false);
      refreshSpaces();
      setActiveSpaceId(created.space_id);
      toast.success(`"${created.name}" çalışma alanı oluşturuldu ve aktif seçildi`);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdate(
    s: Space,
    patch: Partial<Pick<Space, "name" | "description" | "color" | "archived">>
  ) {
    try {
      await wsApi.updateSpace(s.space_id, patch);
      refreshSpaces();
      setRenameId(null);
      if (patch.archived === true) {
        toast.success(`"${s.name}" arşivlendi`);
      } else if (patch.archived === false) {
        toast.success(`"${s.name}" arşivden geri alındı`);
      } else {
        toast.success("Çalışma alanı güncellendi");
      }
    } catch (err) {
      toast.error(formatApiError(err));
    }
  }

  const activeSpaces = spaces.filter((s) => !s.archived);
  const archivedSpaces = spaces.filter((s) => s.archived);

  return (
    <div className="space-y-6 animate-in fade-in duration-200" data-testid="spaces-settings">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold flex items-center gap-2">
            <Layers className="w-5 h-5 text-primary" strokeWidth={1.5} /> Çalışma Alanları
          </h2>
          <p className="text-xs text-muted-foreground mt-1 max-w-xl">
            Notlarınızı farklı bağlamlara ayırmak için çalışma alanları oluşturun. Üst menüdeki Inkwell logosunun
            yanından aktif çalışma alanını değiştirebilirsiniz; yeni eklediğiniz tüm notlar aktif çalışma alanına kaydedilir.
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => setCreating((v) => !v)}
          data-testid="space-create-btn"
          className="cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4 mr-1" /> Yeni Çalışma Alanı
        </Button>
      </div>

      {creating && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-border bg-secondary/30 p-4 space-y-3"
          data-testid="space-create-form"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="new-space-name" className="text-xs font-medium text-foreground">
                Çalışma alanı adı
              </label>
              <Input
                id="new-space-name"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Örn. İş, Araştırma, Kişisel Projeler"
                className="h-9"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="new-space-desc" className="text-xs font-medium text-foreground">
                Açıklama (isteğe bağlı)
              </label>
              <Input
                id="new-space-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Kısa bir not veya kapsam"
                className="h-9"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Renk:</span>
              <div className="flex gap-1.5" role="radiogroup" aria-label="Çalışma alanı rengi">
                {SPACE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={color === c}
                    aria-label={c}
                    onClick={() => setColor(c)}
                    className={`h-5 w-5 rounded-full border-2 transition-transform cursor-pointer ${
                      color === c ? "border-foreground scale-110" : "border-transparent"
                    }`}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                size="sm"
                type="button"
                variant="ghost"
                onClick={() => setCreating(false)}
                className="cursor-pointer"
              >
                Vazgeç
              </Button>
              <Button size="sm" type="submit" disabled={!name.trim() || busy} className="cursor-pointer">
                Oluştur
              </Button>
            </div>
          </div>
        </form>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {activeSpaces.map((s) => {
          const isCurrentActive = s.space_id === activeSpaceId;
          return (
            <div
              key={s.space_id}
              data-testid={`space-card-${s.space_id}`}
              className={`group rounded-xl border p-4 transition-all ${
                isCurrentActive
                  ? "border-primary/60 bg-primary/5 ring-1 ring-primary/20"
                  : "border-border bg-background hover:border-border/80"
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-3 w-3 rounded-full shrink-0"
                  style={{ background: s.color || "#6366f1" }}
                />
                {renameId === s.space_id ? (
                  <RenameSpaceInline
                    initial={s.name}
                    onSave={(nextName) => handleUpdate(s, { name: nextName })}
                    onCancel={() => setRenameId(null)}
                  />
                ) : (
                  <span className="flex-1 truncate font-medium text-sm text-foreground">
                    {s.name}
                  </span>
                )}

                {isCurrentActive && (
                  <span className="text-[10px] font-semibold text-primary px-1.5 py-0.5 rounded bg-primary/10 shrink-0">
                    Aktif
                  </span>
                )}
                {s.is_default && (
                  <span className="text-[10px] text-muted-foreground shrink-0">Varsayılan</span>
                )}
              </div>

              {s.description && (
                <p className="mt-1.5 text-xs text-muted-foreground line-clamp-2">{s.description}</p>
              )}

              <div className="mt-3 pt-2.5 border-t border-border/50 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3 text-muted-foreground">
                  <span>{s.object_count} not</span>
                  <Link
                    to={`/spaces/${s.space_id}`}
                    className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
                  >
                    Notları gör <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>

                <div className="flex items-center gap-1">
                  {!isCurrentActive && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px] cursor-pointer"
                      onClick={() => {
                        setActiveSpaceId(s.space_id);
                        toast.success(`Aktif çalışma alanı: ${s.name}`);
                      }}
                    >
                      Aktif yap
                    </Button>
                  )}
                  <button
                    type="button"
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                    aria-label="Yeniden adlandır"
                    title="Yeniden adlandır"
                    onClick={() => setRenameId(s.space_id)}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  {!s.is_default && (
                    <button
                      type="button"
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                      aria-label="Arşivle"
                      title="Arşivle"
                      onClick={() => handleUpdate(s, { archived: true })}
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {archivedSpaces.length > 0 && (
        <div className="border-t border-border/60 pt-5 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Arşivlenen Çalışma Alanları
          </h3>
          <ul className="space-y-1.5">
            {archivedSpaces.map((s) => (
              <li
                key={s.space_id}
                className="flex items-center gap-2.5 rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-xs text-muted-foreground"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full opacity-60 shrink-0"
                  style={{ background: s.color || "#64748b" }}
                />
                <span className="flex-1 truncate font-medium text-foreground/80">
                  {s.name} · {s.object_count} not
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs cursor-pointer"
                  onClick={() => handleUpdate(s, { archived: false })}
                >
                  <ArchiveRestore className="w-3.5 h-3.5 mr-1" /> Geri al
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ArchivedItemsSettings spaces={spaces} />
    </div>
  );
}

function RenameSpaceInline({
  initial,
  onSave,
  onCancel,
}: {
  initial: string;
  onSave: (v: string) => void;
  onCancel: () => void;
}) {
  const [v, setV] = useState(initial);
  return (
    <form
      className="flex flex-1 items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) onSave(v.trim());
      }}
    >
      <Input
        autoFocus
        value={v}
        onChange={(e) => setV(e.target.value)}
        className="h-7 text-xs"
        aria-label="Yeni çalışma alanı adı"
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
      />
      <button type="submit" className="rounded p-1 hover:bg-muted cursor-pointer" aria-label="Kaydet">
        <Check className="w-3.5 h-3.5 text-emerald-600" />
      </button>
      <button type="button" className="rounded p-1 hover:bg-muted cursor-pointer" aria-label="Vazgeç" onClick={onCancel}>
        <X className="w-3.5 h-3.5" />
      </button>
    </form>
  );
}
