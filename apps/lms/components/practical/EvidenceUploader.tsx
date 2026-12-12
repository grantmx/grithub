"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { type DragEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { confirmUploadAction, evidenceStampAction } from "@/app/(learn)/practical-actions";
import { ACCEPT_ATTRIBUTE, fileProblem, MAX_EVIDENCE_ITEMS } from "@/lib/evidenceRules";
import { shrinkPhoto } from "@/lib/photoShrink";
import { Icon } from "../Icon";
import styles from "../learn/learn.module.css";
import clsx from "clsx";

type Row = { key: string; name: string; percent: number; state: "preparing" | "uploading" | "done" | "error"; message?: string };

/** How often the laptop checks for files added from the phone (design.md §14, 2026-12-10). */
const POLL_MS = 5000;
const LAPTOP = "(hover: hover) and (pointer: fine)";

/**
 * Direct, private uploads with per-file progress (design.md L8). Files go
 * from the browser straight to storage (never through a function); large
 * files use multipart upload, which retries failed parts. Each finished
 * upload is confirmed on the server (type, size, checksum, scan) before it
 * appears in the evidence list.
 *
 * Laptops get a drop box with the phone QR code beside it; phones get Take
 * photo and Add files. Photos are shrunk to about 2500 px before upload, and
 * the laptop picks up files added from the phone by itself (2026-12-10).
 */
export function EvidenceUploader({
  submissionId,
  existing,
  enabled,
  qr,
}: {
  submissionId: string;
  existing: number;
  enabled: boolean;
  /** The QR code for continuing on a phone (server-rendered). */
  qr?: ReactNode;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [over, setOver] = useState(false);
  const [arrived, setArrived] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const stamp = useRef<string | null>(null);
  const update = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const full = existing >= MAX_EVIDENCE_ITEMS;

  // Files added on the phone show up here without a reload.
  useEffect(() => {
    if (!enabled || !window.matchMedia(LAPTOP).matches) return;
    let stopped = false;
    async function check() {
      if (stopped || busy.current || document.visibilityState !== "visible") return;
      const now = await evidenceStampAction(submissionId).catch(() => null);
      if (stopped || now === null) return;
      if (stamp.current !== null && now !== stamp.current && !busy.current) {
        setArrived("New evidence arrived from your phone.");
        router.refresh();
      }
      stamp.current = now;
    }
    void check();
    const timer = window.setInterval(() => void check(), POLL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [enabled, submissionId, router]);

  async function send(original: File) {
    const key = `${original.name}-${original.size}-${Math.random()}`;
    setRows((rs) => [...rs, { key, name: original.name, percent: 0, state: "preparing" }]);
    const file = await shrinkPhoto(original);
    const problem = fileProblem(file.name, file.type, file.size);
    if (problem) return update(key, { state: "error", message: problem });
    update(key, { name: file.name, state: "uploading" });
    try {
      const blob = await upload(`evidence/${submissionId}/${file.name}`, file, {
        access: "private",
        handleUploadUrl: "/api/evidence/upload",
        clientPayload: JSON.stringify({ submissionId }),
        contentType: file.type,
        multipart: file.size > 5 * 1024 * 1024,
        onUploadProgress: (e) => update(key, { percent: Math.round(e.percentage) }),
      });
      const res = await confirmUploadAction(submissionId, blob.pathname, file.name);
      if (res.ok) update(key, { state: "done", percent: 100 });
      else update(key, { state: "error", message: res.message });
    } catch (e) {
      const msg = e instanceof Error && e.message ? e.message : "The upload failed. Check your connection and try again.";
      update(key, { state: "error", message: msg });
    }
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const room = MAX_EVIDENCE_ITEMS - existing - rows.filter((r) => r.state === "preparing" || r.state === "uploading").length;
    const list = [...files].slice(0, Math.max(0, room));
    if (list.length < files.length) {
      setRows((rs) => [
        ...rs,
        { key: `room-${Math.random()}`, name: `${files.length - list.length} file(s) not added`, percent: 0, state: "error", message: `You can add up to ${MAX_EVIDENCE_ITEMS} items.` },
      ]);
    }
    if (!list.length) return;
    busy.current = true;
    setArrived(null);
    try {
      await Promise.all(list.map(send));
    } finally {
      for (const input of [picker.current, camera.current]) if (input) input.value = "";
      // Our own uploads aren't announced as phone arrivals.
      stamp.current = await evidenceStampAction(submissionId).catch(() => null);
      busy.current = false;
      // Show the confirmed list from the server; finished rows are now in it.
      router.refresh();
      setRows((rs) => rs.filter((r) => r.state === "error"));
    }
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setOver(false);
    if (!full) void onFiles(e.dataTransfer.files);
  }

  if (!enabled) {
    return <p className={styles.hint}>{/* TODO(copy) */}File uploads aren&apos;t available right now. You can still add links.</p>;
  }
  return (
    <div className={styles.stack}>
      {/* Laptops: drop box, with the phone QR beside it. */}
      <div className={styles.uploadRow}>
        <div
          className={clsx(styles.dropZone, over && styles.dropZoneOver)}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = full ? "none" : "copy";
            setOver(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
          }}
          onDrop={onDrop}
          onClick={(e) => {
            if (e.target === e.currentTarget && !full) picker.current?.click();
          }}
        >
          <Icon name="upload" />
          <p className={styles.dropTitle}>{full ? `You've added ${MAX_EVIDENCE_ITEMS} items, the most allowed.` : "Drag files here"}</p>
          {full ? null : (
            <p className={styles.hint} style={{ margin: 0 }}>
              or{" "}
              <label className={styles.secondary}>
                Choose files
                <input ref={picker} type="file" multiple accept={ACCEPT_ATTRIBUTE} className={styles.srOnly} onChange={(e) => void onFiles(e.currentTarget.files)} />
              </label>
            </p>
          )}
        </div>
        {qr && !full ? <div className={styles.qrBox}>{qr}</div> : null}
      </div>

      {/* Phones and tablets: camera first, then the gallery or files. */}
      <div className={styles.phoneButtons}>
        <label className={styles.button} aria-disabled={full}>
          <Icon name="camera" /> Take photo
          <input
            ref={camera}
            type="file"
            accept="image/*"
            capture="environment"
            className={styles.srOnly}
            onChange={(e) => void onFiles(e.currentTarget.files)}
            disabled={full}
          />
        </label>
        <label className={styles.secondary} aria-disabled={full}>
          <Icon name="upload" /> Add files
          <input type="file" multiple accept={ACCEPT_ATTRIBUTE} className={styles.srOnly} onChange={(e) => void onFiles(e.currentTarget.files)} disabled={full} />
        </label>
      </div>

      <noscript>
        <p className={styles.hint}>Uploading files needs JavaScript. You can still add links.</p>
      </noscript>
      <p className={styles.hint} aria-live="polite" style={{ margin: 0 }}>
        {arrived ?? ""}
      </p>
      {rows.length ? (
        <ul className={styles.list} aria-live="polite">
          {rows.map((r) => (
            <li key={r.key} className={styles.listItem}>
              <span>{r.name}</span>
              {r.state === "preparing" ? (
                <span className={styles.hint}>Preparing…</span>
              ) : r.state === "uploading" ? (
                <span className={styles.hint}>
                  <progress max={100} value={r.percent} aria-label={`Uploading ${r.name}`} /> {r.percent}%
                </span>
              ) : r.state === "done" ? (
                <span className={styles.statusDone}>✓ Uploaded</span>
              ) : (
                <span className={styles.saveBad}>{r.message}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
