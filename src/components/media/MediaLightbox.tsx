import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import EditedImage from "@/components/media/EditedImage";
import type { MediaImage } from "@/lib/mediaNotes";

/** Full-size view of a note's pictures; arrow keys move between them. */
export default function MediaLightbox({ images, index, title, onClose }: { images: MediaImage[]; index: number; title: string; onClose: () => void }) {
  const [at, setAt] = useState(index);
  const many = images.length > 1;
  const go = (step: number) => setAt((i) => (i + step + images.length) % images.length);

  useEffect(() => {
    if (!many) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const img = images[at];
  if (!img) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl border-border bg-background p-2" aria-describedby={undefined} data-testid="media-lightbox">
        <DialogHeader className="sr-only">
          <DialogTitle>{img.caption || title || "Resim"}</DialogTitle>
        </DialogHeader>
        <div className="relative flex items-center justify-center">
          <EditedImage key={at} src={img.url} alt={img.caption || title} edit={img.edit} fit="contain" maxHeight="82vh" className="rounded" />
          {many && (
            <>
              <button type="button" onClick={() => go(-1)} aria-label="Önceki resim" className="absolute left-2 rounded-full bg-black/60 p-2 text-white hover:bg-black/80">
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button type="button" onClick={() => go(1)} aria-label="Sonraki resim" className="absolute right-2 rounded-full bg-black/60 p-2 text-white hover:bg-black/80">
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}
        </div>
        {(many || img.caption) && (
          <p className="pb-1 text-center text-xs text-muted-foreground">
            {many && <span className="font-mono">{at + 1} / {images.length}</span>}
            {many && img.caption ? " · " : ""}
            {img.caption}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
