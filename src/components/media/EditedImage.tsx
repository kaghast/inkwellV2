import React, { useState } from "react";
import { editLayout, type ImageEdit } from "@/lib/imageEdit";

interface Props {
  src: string;
  alt: string;
  edit?: ImageEdit;
  /** "cover" fills the (positioned) parent; "contain" takes the picture's own shape up to maxHeight. */
  fit: "cover" | "contain";
  /** CSS length, for "contain". */
  maxHeight?: string;
  className?: string;
  onError?: () => void;
  onClick?: (e: React.MouseEvent) => void;
}

/** A picture as it was cropped, turned and coloured in the block editor. */
export default function EditedImage({ src, alt, edit, fit, maxHeight = "34rem", className = "", onError, onClick }: Props) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const common = { src, alt, loading: "lazy" as const, referrerPolicy: "no-referrer" as const, onError, draggable: false };

  if (!edit) {
    return fit === "cover" ? (
      <img {...common} onClick={onClick} className={`absolute inset-0 h-full w-full object-cover ${className}`} />
    ) : (
      <img {...common} onClick={onClick} style={{ maxHeight }} className={`h-auto w-auto max-w-full object-contain ${className}`} />
    );
  }

  // The size in the block may be missing or of an older file: the loaded picture wins
  const natural = size || edit.natural;
  const l = editLayout(edit, natural || { w: 1, h: 1 });
  const frame: React.CSSProperties =
    fit === "cover"
      ? { position: "absolute", left: "50%", top: "50%", translate: "-50% -50%", width: `max(100cqw, calc(100cqh * ${l.aspect}))`, aspectRatio: String(l.aspect) }
      : { position: "relative", width: `min(100%, calc(${maxHeight} * ${l.aspect}))`, aspectRatio: String(l.aspect) };
  const picture = (
    <span
      onClick={onClick}
      style={{ ...frame, display: "block", overflow: "hidden", borderRadius: fit === "contain" && edit.crop?.round ? "50%" : undefined }}
      className={fit === "contain" ? className : ""}
      data-testid="edited-image"
    >
      <img
        {...common}
        onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth || 1, h: e.currentTarget.naturalHeight || 1 })}
        style={{
          position: "absolute",
          width: `${l.width}%`,
          height: `${l.height}%`,
          left: `${l.left}%`,
          top: `${l.top}%`,
          maxWidth: "none",
          transform: l.transform,
          filter: edit.filter || undefined,
          visibility: natural ? undefined : "hidden",
        }}
      />
    </span>
  );
  return fit === "cover" ? (
    <span className={`absolute inset-0 block overflow-hidden ${className}`} style={{ containerType: "size" }}>
      {picture}
    </span>
  ) : (
    picture
  );
}
