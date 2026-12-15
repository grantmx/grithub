"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import {
  setLibraryPictureAction,
  resetLibraryPictureAction,
} from "@/app/admin/library-actions";
import ui from "@/components/ui.module.css";
import {
  PICTURE_ACCEPT,
  PICTURE_MAX_BYTES,
  fileTypeOf,
  picturePathname,
} from "@/lib/library";
import type { StaffLibraryItem } from "@/lib/server/library";
import { Picture } from "./Picture";
import styles from "./library.module.css";

/**
 * The picture in the library Edit dialog (design.md §14, 2026-12-15): the
 * current picture, **Change picture** (PNG/JPG up to 5 MB, cropped to 16:9,
 * saved straight away) and, once changed, **Use automatic picture**.
 */
export function PictureField({
  item,
  uploadsOn,
}: {
  item: StaffLibraryItem;
  uploadsOn: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{
    thumbnail: string | null;
    custom: boolean;
  }>({
    thumbnail: item.thumbnail,
    custom: item.customPicture,
  });
  const [note, setNote] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);
  const [busy, start] = useTransition();

  function choose(file: File | undefined) {
    if (!file) return;
    const type = fileTypeOf(file.name);
    if (!type || (type.mime !== "image/png" && type.mime !== "image/jpeg"))
      return setNote({ tone: "error", text: "Use a PNG or JPG picture." });
    if (file.size > PICTURE_MAX_BYTES)
      return setNote({ tone: "error", text: "Pictures can be up to 5 MB." });
    setNote({ tone: "ok", text: "Uploading the picture…" });
    start(async () => {
      try {
        const blob = await upload(
          picturePathname(crypto.randomUUID(), file.name),
          file,
          {
            access: "private",
            handleUploadUrl: "/api/library/upload",
            contentType: type.mime,
          },
        );
        const res = await setLibraryPictureAction(item.id, blob.pathname);
        if (res.error) return setNote({ tone: "error", text: res.error });
        setPreview({ thumbnail: URL.createObjectURL(file), custom: true });
        setNote({ tone: "ok", text: "Picture changed. Learners see it now." });
        router.refresh();
      } catch (err) {
        setNote({
          tone: "error",
          text:
            err instanceof Error && err.message
              ? err.message
              : "The upload failed. Try again.",
        });
      }
    });
  }

  function resetToAutomatic() {
    setNote(null);
    start(async () => {
      const res = await resetLibraryPictureAction(item.id);
      if (res.error) return setNote({ tone: "error", text: res.error });
      setPreview({
        thumbnail:
          item.kind === "video" ? (item.video?.thumbnailUrl ?? null) : null,
        custom: false,
      });
      setNote({
        tone: "ok",
        text: "Back to the automatic picture. It may take a moment to appear.",
      });
      router.refresh();
    });
  }

  return (
    <div className={ui.field}>
      <span className={ui.label} id={`${id}-label`}>
        Picture
      </span>
      <div
        className={styles.pictureField}
        aria-labelledby={`${id}-label`}
        role="group"
      >
        <div className={styles.frame}>
          <Picture item={{ ...item, thumbnail: preview.thumbnail }} />
        </div>
        <div className={ui.stack}>
          <input
            ref={input}
            type="file"
            accept={PICTURE_ACCEPT}
            hidden
            onChange={(e) => {
              choose(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className={ui.secondary}
            onClick={() => input.current?.click()}
            disabled={busy || !uploadsOn}
          >
            Change picture
          </button>
          {preview.custom ? (
            <button
              type="button"
              className={ui.textButton}
              onClick={resetToAutomatic}
              disabled={busy}
            >
              Use automatic picture
            </button>
          ) : null}
        </div>
      </div>
      <p
        className={ui.hint}
        role={note?.tone === "error" ? "alert" : "status"}
        aria-live="polite"
      >
        {note?.text ?? "PNG or JPG, up to 5 MB. It's cropped to a 16:9 shape."}
      </p>
    </div>
  );
}
