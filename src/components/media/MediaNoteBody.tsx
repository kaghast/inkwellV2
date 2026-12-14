import React, { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Calendar, ImageOff, Images, MapPin, NotebookPen } from "lucide-react";
import { DeadLinkBadge, Favicon, hostOf, useDeadLink, useLinkPreview } from "@/components/LinkPreview";
import EditedImage from "@/components/media/EditedImage";
import MediaLightbox from "@/components/media/MediaLightbox";
import { formatDisplayDatetime } from "@/lib/datetime";
import { BOOKMARK_TYPE_ID } from "@/lib/objectTypes";
import type { MediaImage, MediaLink, NoteMedia } from "@/lib/mediaNotes";
import type { LocationItem, Note } from "@/types";

/** "feed" = full-width card in a mixed list; "grid" = narrow card in a grid of one media type. */
export type MediaView = "feed" | "grid";

interface Props {
  note: Note;
  media: NoteMedia;
  view: MediaView;
  detailPath: string;
  location?: LocationItem | null;
  /** Pin and menu buttons of the card. */
  actions: ReactNode;
  /** Areas, linked files: shown under the text when the note has any. */
  extras?: ReactNode;
}

/** Date, place, tags and people in one quiet line. */
function MetaLine({ note, location, lead, detailPath }: Pick<Props, "note" | "location" | "detailPath"> & { lead?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted-foreground">
      {lead}
      <Link to={detailPath} className="inline-flex items-center gap-1 whitespace-nowrap hover:text-foreground" title="Notu aç">
        <Calendar className="h-3 w-3" />
        {formatDisplayDatetime(note.date) || note.date}
      </Link>
      {location && (
        <Link to={`/location/${location.location_id}`} className="inline-flex items-center gap-1 text-primary hover:underline">
          <MapPin className="h-3 w-3" />
          {location.name}
        </Link>
      )}
      {note.tags?.map((t) => (
        <Link key={t} to={`/tag/${encodeURIComponent(t)}`} className="text-sky-600 hover:underline dark:text-sky-400">
          #{t}
        </Link>
      ))}
      {note.people?.map((p) => (
        <Link key={p} to={`/person/${encodeURIComponent(p)}`} className="text-emerald-600 hover:underline dark:text-emerald-400">
          @{p}
        </Link>
      ))}
    </div>
  );
}

// -------------------------------------------------------------- bookmark
function BookmarkBody({ note, link, text, view, detailPath, location, actions, extras }: Props & { link: MediaLink; text: string }) {
  const preview = useLinkPreview(link.url);
  const dead = useDeadLink(link.url);
  const host = hostOf(link.url);
  const covers = [link.image, note.cover || "", preview?.image || ""].filter((u) => /^https?:\/\//i.test(u));
  const [failed, setFailed] = useState<string[]>([]);
  const cover = covers.find((u) => !failed.includes(u));
  const title = note.title || link.title || (preview?.has_title ? preview.title : "") || host;
  const excerpt = text || link.description || preview?.description || dead?.reason || "";
  const status = note.custom_fields?.reading_status;
  const grid = view === "grid";

  const coverBox = (
    <a
      href={link.url}
      target="_blank"
      rel="noreferrer"
      tabIndex={-1}
      aria-hidden
      className={`block shrink-0 overflow-hidden bg-muted ${grid ? "aspect-[16/10] w-full" : "aspect-[3/2] w-24 self-start rounded-md sm:w-36"} ${dead ? "opacity-60 grayscale" : ""}`}
    >
      {cover ? (
        <img
          src={cover}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed((f) => [...f, cover])}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : (
        <span className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-2">
          <Favicon src={preview?.favicon} className="h-7 w-7" />
          <span className="max-w-full truncate text-[10px] text-muted-foreground">{host}</span>
        </span>
      )}
    </a>
  );

  return (
    <div className={grid ? "flex h-full flex-col" : "flex gap-3.5 p-3"} data-testid="media-bookmark">
      {coverBox}
      <div className={`flex min-w-0 flex-1 flex-col gap-1 ${grid ? "p-3" : ""}`}>
        <div className="flex items-start gap-2">
          <a
            href={link.url}
            target="_blank"
            rel="noreferrer"
            title={link.url}
            className="line-clamp-2 min-w-0 flex-1 text-[15px] font-semibold leading-snug text-foreground [overflow-wrap:anywhere] hover:text-primary"
            data-testid={`note-title-link-${note.note_id}`}
          >
            {title}
          </a>
          <div className="-mr-1 -mt-1 flex shrink-0 items-center">
            <Link to={detailPath} title="Notu aç" aria-label="Notu aç" className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">
              <NotebookPen className="h-3.5 w-3.5" />
            </Link>
            {actions}
          </div>
        </div>
        {excerpt && <p className={`m-0 text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere] ${grid ? "line-clamp-3" : "line-clamp-2"}`}>{excerpt}</p>}
        {extras}
        <div className="mt-auto pt-1">
          <MetaLine
            note={note}
            location={location}
            detailPath={detailPath}
            lead={
              <>
                <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground/80">
                  <Favicon src={preview?.favicon} className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{host}</span>
                </span>
                <DeadLinkBadge dead={dead} />
                {status && <span className="rounded border border-border px-1.5 text-[10px]">{String(status)}</span>}
              </>
            }
          />
        </div>
      </div>
    </div>
  );
}

// -------------------------------------------------------------- pictures
function Tile({ image, label, onOpen, className = "", contain = false, natural = false, more = 0 }: { image: MediaImage; label: string; onOpen: () => void; className?: string; contain?: boolean; natural?: boolean; more?: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <button type="button" onClick={onOpen} aria-label={more ? `${label}, ${more} resim daha` : label} className={`relative block cursor-zoom-in overflow-hidden bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${className}`}>
      {failed ? (
        <span className="flex h-full min-h-32 w-full items-center justify-center text-muted-foreground">
          <ImageOff className="h-6 w-6" />
        </span>
      ) : contain ? (
        <>
          {/* Soft backdrop of the same picture fills the sides of portrait images */}
          <EditedImage src={image.url} alt="" edit={image.edit} fit="cover" className="scale-110 opacity-40 blur-2xl" />
          <EditedImage src={image.url} alt={label} edit={image.edit} fit="contain" maxHeight="34rem" onError={() => setFailed(true)} className="relative mx-auto" />
        </>
      ) : natural ? (
        <EditedImage src={image.url} alt={label} edit={image.edit} fit="contain" maxHeight="60rem" onError={() => setFailed(true)} className="!w-full" />
      ) : (
        <EditedImage src={image.url} alt={label} edit={image.edit} fit="cover" onError={() => setFailed(true)} className="transition-transform duration-300 hover:scale-[1.03]" />
      )}
      {more > 0 && <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-2xl font-semibold text-white">+{more}</span>}
    </button>
  );
}

/** Where each picture sits in the collage, by how many are shown (6 columns × 4 rows). */
const COLLAGE: Record<number, string[]> = {
  2: ["col-span-3 row-span-4", "col-span-3 row-span-4"],
  3: ["col-span-4 row-span-4", "col-span-2 row-span-2", "col-span-2 row-span-2"],
  4: ["col-span-4 row-span-2", "col-span-2 row-span-2", "col-span-2 row-span-2", "col-span-4 row-span-2"],
  5: ["col-span-3 row-span-2", "col-span-3 row-span-2", "col-span-2 row-span-2", "col-span-2 row-span-2", "col-span-2 row-span-2"],
};

function PicturesBody({ note, media, view, detailPath, location, actions, extras }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  const { images, text } = media;
  const shown = images.slice(0, 5);
  const single = images.length === 1;
  const caption = text || (single ? images[0].caption : "");
  const title = note.title || "Başlıksız Not";
  const label = (i: number) => images[i].caption || `${title} (${i + 1})`;

  return (
    <div data-testid={single ? "media-image" : "media-gallery"}>
      {single ? (
        <Tile image={images[0]} label={images[0].caption || title} onOpen={() => setOpen(0)} contain={view === "feed"} natural className="w-full" />
      ) : (
        <div className={`relative grid grid-cols-6 grid-rows-4 gap-1 ${view === "feed" ? "aspect-[16/10]" : "aspect-square"}`}>
          {shown.map((img, i) => (
            <Tile key={`${img.url}-${i}`} image={img} label={label(i)} onOpen={() => setOpen(i)} className={COLLAGE[shown.length][i]} more={i === shown.length - 1 ? images.length - shown.length : 0} />
          ))}
          <span className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white">
            <Images className="h-3 w-3" /> {images.length}
          </span>
        </div>
      )}
      <div className="flex items-start gap-2 px-3.5 py-2.5">
        <div className="min-w-0 flex-1 space-y-1">
          <Link to={detailPath} className="line-clamp-2 text-[15px] font-semibold leading-snug [overflow-wrap:anywhere] hover:underline" data-testid={`note-title-link-${note.note_id}`}>
            {title}
          </Link>
          {caption && caption !== title && <p className="m-0 line-clamp-2 text-[13px] leading-snug text-muted-foreground">{caption}</p>}
          <MetaLine note={note} location={location} detailPath={detailPath} />
          {extras}
        </div>
        <div className="-mr-1.5 flex shrink-0 items-center">{actions}</div>
      </div>
      {open !== null && <MediaLightbox images={images} index={open} title={title} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Body of a bookmark or picture note in a list. */
export default function MediaNoteBody({ media: full, ...rest }: Props) {
  // A place written on the last line already stands next to the date
  const media = rest.location ? { ...full, text: full.text.replace(`📍 ${rest.location.name}`, "").trim() } : full;
  const props = { ...rest, media };
  if (props.note.note_type_id === BOOKMARK_TYPE_ID) return <BookmarkBody {...props} link={props.media.links[0]} text={props.media.text} />;
  return <PicturesBody {...props} />;
}
