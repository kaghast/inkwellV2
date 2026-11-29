import React, { useState } from "react";
import {
  MessageSquare,
  Send,
  Trash2,
  Edit2,
  Check,
  X,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  extractCommentsFromContent,
  updateCommentInNote,
  deleteCommentFromNote,
  NoteComment,
} from "@/lib/comments";
import { appendPlainTextBlockToBlokContent } from "@/lib/blokContent";
import { toast } from "sonner";

interface Props {
  noteId?: string;
  content: string;
  contentMode?: string | null;
  onContentChange: (newContent: string, changeSummary?: string) => Promise<void> | void;
  disabled?: boolean;
  defaultExpanded?: boolean;
}

export default function NoteCommentsSection({
  content,
  contentMode,
  onContentChange,
  disabled = false,
}: Props) {
  // Legacy comments stored outside doc.blocks on older notes (kept visible so no history is lost)
  const { comments } = extractCommentsFromContent(content);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newCommentText, setNewCommentText] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");

  const handleAddComment = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = newCommentText.trim();
    if (!trimmed) return;

    setIsSubmitting(true);
    try {
      // Comments are added as pure plain-text paragraph blocks inside the note's Blok document
      const updatedContent = appendPlainTextBlockToBlokContent(content, trimmed, contentMode);

      await onContentChange(updatedContent, "Yorum bloğu eklendi");
      setNewCommentText("");
      setShowAddForm(false);
      toast.success("Yorum düz metin bloğu olarak eklendi");
    } catch (err: any) {
      toast.error(err?.message || "Yorum eklenirken hata oluştu");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartEdit = (c: NoteComment) => {
    setEditingCommentId(c.id);
    setEditingText(c.content);
  };

  const handleSaveEdit = async (commentId: string) => {
    if (!editingText.trim()) return;
    try {
      const updatedContent = updateCommentInNote(content, commentId, editingText.trim());
      await onContentChange(updatedContent, "Yorum güncellendi");
      setEditingCommentId(null);
      setEditingText("");
      toast.success("Yorum güncellendi");
    } catch (err: any) {
      toast.error(err?.message || "Yorum güncellenirken hata oluştu");
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      const updatedContent = deleteCommentFromNote(content, commentId);
      await onContentChange(updatedContent, "Yorum silindi");
      toast.success("Yorum silindi");
    } catch (err: any) {
      toast.error(err?.message || "Yorum silinirken hata oluştu");
    }
  };

  if (disabled && comments.length === 0) {
    return null;
  }

  return (
    <div className="mt-3 pt-2.5 border-t border-border/40 select-none">
      {/* Compact action row */}
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        {comments.length > 0 ? (
          <div className="flex items-center gap-1.5 font-medium text-foreground/80">
            <MessageSquare className="w-3.5 h-3.5 text-primary" />
            <span>Eski Yorumlar ({comments.length})</span>
          </div>
        ) : (
          <span />
        )}

        {!disabled && !showAddForm && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setShowAddForm(true)}
            className="min-h-[36px] sm:min-h-0 sm:h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1 cursor-pointer font-medium"
            data-testid="show-add-comment-btn"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Yorum Ekle</span>
          </Button>
        )}
      </div>

      <div className="space-y-2.5 select-text">
        {/* Legacy embedded comments (if any exist on older notes) */}
        {comments.length > 0 && (
          <div className="space-y-2 pt-2">
            {comments.map((c) => {
              const isEditing = editingCommentId === c.id;

              return (
                <div
                  key={c.id}
                  className="p-2.5 rounded-lg bg-muted/25 border border-border/50 hover:border-border transition-colors group relative"
                  data-testid="note-comment-item"
                >
                  <div className="flex items-center justify-between gap-2 mb-1 text-[11px] text-muted-foreground">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono tabular-nums text-muted-foreground">
                        {new Date(c.createdAt).toLocaleString("tr-TR", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      {c.updatedAt && (
                        <span className="text-[10px] italic opacity-60">(düzenlendi)</span>
                      )}
                    </div>

                    {!disabled && !isEditing && (
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(c)}
                          className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                          title="Yorumu Düzenle"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteComment(c.id)}
                          className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
                          title="Yorumu Sil"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>

                  {isEditing ? (
                    <div className="space-y-2 mt-1">
                      <Textarea
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        className="text-xs min-h-[60px] bg-background"
                        autoFocus
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingCommentId(null)}
                          className="h-7 px-2 text-[11px]"
                        >
                          <X className="w-3 h-3 mr-1" /> İptal
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => handleSaveEdit(c.id)}
                          className="h-7 px-2 text-[11px]"
                        >
                          <Check className="w-3 h-3 mr-1" /> Kaydet
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-foreground/90 whitespace-pre-wrap leading-relaxed">
                      {c.content}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Plain-text comment block composer */}
        {!disabled && showAddForm && (
          <form onSubmit={handleAddComment} className="pt-1.5">
            <div className="rounded-lg border border-border/80 bg-background p-2.5 focus-within:border-primary/60 transition-colors">
              <Textarea
                value={newCommentText}
                onChange={(e) => setNewCommentText(e.target.value)}
                placeholder="Yorum ekleyin (nota düz metin bloğu olarak eklenir)..."
                className="text-sm sm:text-xs border-0 p-0 focus-visible:ring-0 shadow-none resize-y min-h-[54px] bg-transparent"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    void handleAddComment();
                  } else if (e.key === "Escape") {
                    setShowAddForm(false);
                    setNewCommentText("");
                  }
                }}
                data-testid="note-comment-input"
              />

              <div className="flex items-center justify-between pt-2 mt-1.5 border-t border-border/40 text-xs">
                <span className="text-[11px] text-muted-foreground">
                  Düz metin blok · Ctrl+Enter
                </span>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setShowAddForm(false);
                      setNewCommentText("");
                    }}
                    className="min-h-[36px] sm:min-h-0 sm:h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    İptal
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!newCommentText.trim() || isSubmitting}
                    className="min-h-[36px] sm:min-h-0 sm:h-7 px-3 text-xs gap-1 cursor-pointer"
                    data-testid="note-comment-submit-btn"
                  >
                    <Send className="w-3 h-3" />
                    <span>Ekle</span>
                  </Button>
                </div>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
