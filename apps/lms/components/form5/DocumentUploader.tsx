"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { confirmDocumentFileAction } from "@/app/admin/form5-actions";
import {
  DOCUMENT_ACCEPT,
  DOCUMENT_FILE_HELP,
  documentFileProblem,
  documentMimeType,
  documentStoragePath,
} from "@/lib/documentFiles";
import ui from "@/components/ui.module.css";
import styles from "./form5.module.css";

/**
 * "Attach file" for a manual Form 5 document (owner decision 2026-12-22):
 * choosing a file uploads it straight from the browser to private storage,
 * then a server confirmation checks the type, size and first bytes, records
 * the checksum and attaches it to the item. The page then shows its link
 * with an ✕ in place of this button.
 */
export function DocumentUploader({ itemCode }: { itemCode: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<{
    kind: "idle" | "uploading" | "error";
    text?: string;
  }>({ kind: "idle" });

  async function send(file: File) {
    const type = documentMimeType(file.name, file.type);
    const problem = documentFileProblem(file.name, type, file.size);
    if (problem) return setState({ kind: "error", text: problem });
    setState({ kind: "uploading", text: "Uploading… 0%" });
    try {
      const blob = await upload(documentStoragePath(itemCode, file.name), file, {
        access: "private",
        handleUploadUrl: "/api/compliance/document-upload",
        clientPayload: JSON.stringify({ itemCode }),
        contentType: type,
        multipart: file.size > 5 * 1024 * 1024,
        onUploadProgress: (p) =>
          setState({ kind: "uploading", text: `Uploading… ${Math.round(p.percentage)}%` }),
      });
      setState({ kind: "uploading", text: "Checking the file…" });
      const res = await confirmDocumentFileAction(itemCode, blob.pathname, file.name);
      if (!res.ok) return setState({ kind: "error", text: res.message });
      setState({ kind: "idle" });
      router.refresh();
    } catch (err) {
      setState({
        kind: "error",
        text:
          err instanceof Error && err.message
            ? err.message
            : "The upload failed. Check your connection and try again.",
      });
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={DOCUMENT_ACCEPT}
        hidden
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void send(f);
        }}
      />
      <button
        type="button"
        className={ui.secondary}
        disabled={state.kind === "uploading"}
        onClick={() => input.current?.click()}
        aria-describedby={`doc-file-hint-${itemCode}`}
      >
        Attach file
      </button>
      <span
        id={`doc-file-hint-${itemCode}`}
        role="status"
        aria-live="polite"
        className={state.kind === "error" ? styles.bad : styles.muted}
      >
        {state.text ?? DOCUMENT_FILE_HELP}
      </span>
    </>
  );
}
