"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import {
  useActionState,
  useEffect,
  useId,
  useState,
  useTransition,
} from "react";
import type { FormState } from "@/app/admin/actions";
import {
  addLibraryFileAction,
  addLibraryLinkAction,
  addLibraryVideoAction,
  deleteLibraryResourceAction,
  lookupLibraryVideoAction,
  refreshLibraryPictureAction,
  setLibraryShownAction,
  updateLibraryResourceAction,
} from "@/app/admin/library-actions";
import { Alert } from "@/components/Alert";
import { Dialog, DialogActions } from "@/components/Dialog";
import { Icon } from "@/components/Icon";
import { RowMenu } from "@/components/RowMenu";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import {
  LIBRARY_ACCEPT,
  LIBRARY_DESCRIPTION_MAX,
  LIBRARY_MAX_BYTES,
  LIBRARY_TITLE_MAX,
  fileTypeOf,
  libraryPathname,
  parseVideoUrl,
  titleFromFileName,
} from "@/lib/library";
import type { StaffLibrary, StaffLibraryItem } from "@/lib/server/library";
import { CategoryField } from "./CategoryField";
import { DescriptionClamp } from "./DescriptionClamp";
import { Picture } from "./Picture";
import { PictureField } from "./PictureField";
import { LibraryCategoriesDialog } from "./LibraryCategoriesDialog";
import styles from "./library.module.css";

type Category = StaffLibrary["categories"][number];

type Open =
  | { kind: "file" }
  | { kind: "video" }
  | { kind: "link" }
  | { kind: "edit"; item: StaffLibraryItem }
  | { kind: "delete"; item: StaffLibraryItem }
  | null;

const KIND_LABEL: Record<StaffLibraryItem["kind"], string> = {
  document: "File",
  video: "Video",
  link: "Link",
};
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

/**
 * The library manager (design.md §14, 2026-12-15): Admin → Library and
 * Staff → Library. Categories, Add file, Add video and Add link at the top
 * right; a search box; one table of every item (newest first) with its type,
 * category, opens (people and total, never names) and Live/Hidden; each row's
 * ⋯ menu has Edit, Hide/Show and Delete. Items are live on save.
 */
export function LibraryManager({ data }: { data: StaffLibrary }) {
  const [open, setOpen] = useState<Open>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  const searchId = useId();
  const catName = new Map(data.categories.map((c) => [c.id, c.name]));
  const categoriesOf = (i: StaffLibraryItem) =>
    i.categoryIds.flatMap((c) => catName.get(c) ?? []).join(", ") || "Other";

  const q = query.trim().toLowerCase();
  const rows = data.items.filter(
    (i) =>
      !q ||
      i.title.toLowerCase().includes(q) ||
      (i.description ?? "").toLowerCase().includes(q) ||
      categoriesOf(i).toLowerCase().includes(q),
  );

  function done(message: string) {
    setOpen(null);
    setStatus({ success: message });
  }

  function setShown(item: StaffLibraryItem, shown: boolean) {
    setStatus({});
    startTransition(async () =>
      setStatus(await setLibraryShownAction(item.id, shown)),
    );
  }

  function refreshPicture(item: StaffLibraryItem) {
    setStatus({ success: `Making a picture for ${item.title}…` });
    startTransition(async () =>
      setStatus(await refreshLibraryPictureAction(item.id)),
    );
  }

  function closeMenu(target: HTMLElement) {
    target.closest("details")?.removeAttribute("open");
  }

  return (
    <>
      <div className={styles.header}>
        <h1 className={ui.h1} style={{ margin: 0 }}>
          Library
        </h1>
        <div className={styles.headerActions}>
          <LibraryCategoriesDialog categories={data.categories} />
          <button
            type="button"
            className={styles.addButton}
            onClick={() => setOpen({ kind: "file" })}
            disabled={!data.uploadsOn}
            title={
              data.uploadsOn ? undefined : "Uploads aren't available right now."
            }
          >
            <Icon name="upload" size={18} />
            Add file
          </button>
          <button
            type="button"
            className={styles.addButton}
            onClick={() => setOpen({ kind: "video" })}
          >
            <Icon name="play" size={18} />
            Add video
          </button>
          <button
            type="button"
            className={styles.addButton}
            onClick={() => setOpen({ kind: "link" })}
          >
            <Icon name="link" size={18} />
            Add link
          </button>
        </div>
      </div>
      <p className={ui.hint}>
        Everyone signed in sees these on the Library page, grouped by category.
        New items are live straight away; Hide takes one down without deleting
        it. Opens count the people who viewed, downloaded, played or followed
        each item.
      </p>

      <div aria-live="polite">
        {status.success ? (
          <Alert role="status" tone="success">
            {status.success}
          </Alert>
        ) : null}
      </div>
      {status.error ? (
        <Alert role="alert" tone="error">
          {status.error}
        </Alert>
      ) : null}

      <div className={`${ui.field} ${styles.search}`}>
        <label className={ui.label} htmlFor={searchId}>
          Search
        </label>
        <input
          id={searchId}
          type="search"
          className={ui.input}
          placeholder=" "
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={100}
        />
      </div>

      {data.items.length === 0 ? (
        <p className={ui.muted}>
          Nothing in the library yet. Add a file, a video or a link.
        </p>
      ) : rows.length === 0 ? (
        <p className={ui.muted}>Nothing matches “{query.trim()}”.</p>
      ) : (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <caption className={ui.srOnly}>Library resources</caption>
            <thead>
              <tr>
                <th scope="col">Title</th>
                <th scope="col">Type</th>
                <th scope="col">Categories</th>
                <th scope="col" className={styles.num}>
                  Opened by
                </th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className={ui.srOnly}>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <tr
                  key={i.id}
                  className={i.published ? undefined : styles.hidden}
                >
                  <td>
                    <div className={styles.thumbCell}>
                      <span className={styles.thumbSmall}>
                        <Picture item={i} />
                      </span>
                      <div className={styles.cellTitle}>
                        {i.kind === "document" ? (
                          <a
                            href={`/library/${i.id}/${i.viewable ? "view" : "download"}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {i.title}
                            <span className={ui.srOnly}>
                              {" "}
                              (opens in a new tab)
                            </span>
                          </a>
                        ) : (
                          <a
                            href={i.url ?? "#"}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {i.title}
                            <span className={ui.srOnly}>
                              {" "}
                              (opens in a new tab)
                            </span>
                          </a>
                        )}
                        {i.description ? (
                          <DescriptionClamp
                            title={i.title}
                            meta={i.meta}
                            text={i.description}
                          />
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td>
                    {KIND_LABEL[i.kind]}
                    <div className={styles.meta}>{i.meta}</div>
                  </td>
                  <td>{categoriesOf(i)}</td>
                  <td className={styles.num}>
                    {people(i.people)}
                    <div className={styles.meta}>
                      {i.opens} {i.opens === 1 ? "open" : "opens"}
                    </div>
                  </td>
                  <td>{i.published ? "Live" : "Hidden"}</td>
                  <td>
                    <RowMenu
                      label={`Actions for ${i.title}`}
                      summaryId={`lib-menu-${i.id}`}
                      summary={<Icon name="more" />}
                    >
                      <button
                        type="button"
                        className={styles.menuItem}
                        onClick={(e) => {
                          closeMenu(e.currentTarget);
                          setOpen({ kind: "edit", item: i });
                        }}
                      >
                        Edit
                      </button>
                      {i.kind !== "video" && !i.customPicture ? (
                        <button
                          type="button"
                          className={styles.menuItem}
                          disabled={pending}
                          onClick={(e) => {
                            closeMenu(e.currentTarget);
                            refreshPicture(i);
                          }}
                        >
                          Refresh picture
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={styles.menuItem}
                        disabled={pending}
                        onClick={(e) => {
                          closeMenu(e.currentTarget);
                          setShown(i, !i.published);
                        }}
                      >
                        {i.published
                          ? "Hide from learners"
                          : "Show to learners"}
                      </button>
                      <button
                        type="button"
                        className={styles.menuItemDanger}
                        onClick={(e) => {
                          closeMenu(e.currentTarget);
                          setOpen({ kind: "delete", item: i });
                        }}
                      >
                        Delete
                      </button>
                    </RowMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {open?.kind === "file" ? (
        <Dialog title="Add a file" onClose={() => setOpen(null)}>
          <FileForm
            categories={data.categories}
            onCancel={() => setOpen(null)}
            onDone={done}
          />
        </Dialog>
      ) : null}
      {open?.kind === "video" ? (
        <Dialog title="Add a video" onClose={() => setOpen(null)}>
          <VideoForm
            categories={data.categories}
            onCancel={() => setOpen(null)}
            onDone={done}
          />
        </Dialog>
      ) : null}
      {open?.kind === "link" ? (
        <Dialog title="Add a link" onClose={() => setOpen(null)}>
          <LinkForm
            categories={data.categories}
            onCancel={() => setOpen(null)}
            onDone={done}
          />
        </Dialog>
      ) : null}
      {open?.kind === "edit" ? (
        <Dialog title={`Edit ${open.item.title}`} onClose={() => setOpen(null)}>
          <EditForm
            item={open.item}
            categories={data.categories}
            uploadsOn={data.uploadsOn}
            onCancel={() => setOpen(null)}
            onDone={done}
          />
        </Dialog>
      ) : null}
      {open?.kind === "delete" ? (
        <Dialog
          title={`Delete ${open.item.title}?`}
          onClose={() => setOpen(null)}
        >
          <DeleteForm
            item={open.item}
            onCancel={() => setOpen(null)}
            onDone={done}
          />
        </Dialog>
      ) : null}
    </>
  );
}

// --- Shared fields -----------------------------------------------------------------

function DetailFields({
  categories,
  title,
  onTitle,
  description,
  categoryIds,
  titleHint,
}: {
  categories: Category[];
  title?: string;
  onTitle?: (v: string) => void;
  description?: string | null;
  categoryIds?: string[];
  titleHint?: string;
}) {
  const id = useId();
  return (
    <>
      <div className={ui.field}>
        <label className={ui.label} htmlFor={`${id}-title`}>
          Title
        </label>
        <input
          id={`${id}-title`}
          name="title"
          className={ui.input}
          placeholder=" "
          maxLength={LIBRARY_TITLE_MAX}
          {...(onTitle
            ? { value: title ?? "", onChange: (e) => onTitle(e.target.value) }
            : { defaultValue: title })}
          aria-describedby={titleHint ? `${id}-title-hint` : undefined}
        />
        {titleHint ? (
          <p id={`${id}-title-hint`} className={ui.hint}>
            {titleHint}
          </p>
        ) : null}
      </div>
      <div className={ui.field}>
        <label className={ui.label} htmlFor={`${id}-description`}>
          Description (optional)
        </label>
        <textarea
          id={`${id}-description`}
          name="description"
          className={ui.textarea}
          placeholder=" "
          rows={3}
          maxLength={LIBRARY_DESCRIPTION_MAX}
          defaultValue={description ?? ""}
        />
      </div>
      <CategoryField categories={categories} initial={categoryIds} />
    </>
  );
}

function FormError({ state }: { state: FormState }) {
  return state.error ? (
    <Alert role="alert" tone="error">
      {state.error}
    </Alert>
  ) : null;
}

type FormProps = {
  categories: Category[];
  onCancel: () => void;
  onDone: (message: string) => void;
};

function useDone(state: FormState, onDone: (m: string) => void) {
  useEffect(() => {
    if (state.success) onDone(state.success);
  }, [state, onDone]);
}

// --- Add a file (direct upload, then a server check) -------------------------------------

function FileForm({ categories, onCancel, onDone }: FormProps) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [state, setState] = useState<{
    kind: "idle" | "uploading" | "error";
    text?: string;
  }>({ kind: "idle" });
  const id = useId();

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (!file) return setState({ kind: "error", text: "Choose a file." });
    const type = fileTypeOf(file.name);
    if (!type)
      return setState({
        kind: "error",
        text: "That type of file can't be added. Use PDF, Word, PowerPoint, Excel, CSV, an image or ZIP.",
      });
    if (file.size === 0)
      return setState({ kind: "error", text: "That file is empty." });
    if (file.size > LIBRARY_MAX_BYTES)
      return setState({ kind: "error", text: "Files can be up to 50 MB." });
    setState({ kind: "uploading", text: "Uploading… 0%" });
    try {
      const blob = await upload(
        libraryPathname(crypto.randomUUID(), file.name),
        file,
        {
          access: "private",
          handleUploadUrl: "/api/library/upload",
          contentType: type.mime,
          multipart: file.size > 5 * 1024 * 1024,
          onUploadProgress: (p) =>
            setState({
              kind: "uploading",
              text: `Uploading… ${Math.round(p.percentage)}%`,
            }),
        },
      );
      setState({ kind: "uploading", text: "Checking the file…" });
      const res = await addLibraryFileAction(
        blob.pathname,
        String(form.get("title") ?? ""),
        String(form.get("description") ?? ""),
        form.getAll("categoryId").map(String),
      );
      if (res.error) return setState({ kind: "error", text: res.error });
      router.refresh();
      onDone(res.success ?? "File added to the library.");
    } catch (err) {
      setState({
        kind: "error",
        text:
          err instanceof Error && err.message
            ? err.message
            : "The upload failed. Check your connection and try again.",
      });
    }
  }

  const busy = state.kind === "uploading";
  return (
    <form onSubmit={send} className={ui.stack}>
      {state.kind === "error" ? (
        <Alert role="alert" tone="error">
          {state.text}
        </Alert>
      ) : null}
      <div className={ui.field}>
        <label className={ui.label} htmlFor={`${id}-file`}>
          File
        </label>
        <input
          id={`${id}-file`}
          type="file"
          accept={LIBRARY_ACCEPT}
          aria-describedby={`${id}-file-hint`}
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            setFile(f);
            if (f && !title.trim()) setTitle(titleFromFileName(f.name));
          }}
          disabled={busy}
          required
        />
        <p id={`${id}-file-hint`} className={ui.hint}>
          PDF, Word, PowerPoint, Excel, CSV, PNG or JPG images, or ZIP. Up to 50
          MB.
        </p>
      </div>
      <DetailFields
        categories={categories}
        title={title}
        onTitle={setTitle}
        titleHint="Filled in from the file name; change it if you like."
      />
      <p role="status" aria-live="polite" className={ui.hint}>
        {busy ? state.text : ""}
      </p>
      <DialogActions>
        <button
          type="button"
          className={ui.secondary}
          onClick={onCancel}
          disabled={busy}
        >
          Cancel
        </button>
        <SubmitButton type="submit" className={ui.button} pending={busy}>
          Add file
        </SubmitButton>
      </DialogActions>
    </form>
  );
}

// --- Add a video (paste a link; title and thumbnail filled in) ---------------------------

function VideoForm({ categories, onCancel, onDone }: FormProps) {
  const [state, action] = useActionState(addLibraryVideoAction, {});
  useDone(state, onDone);
  return (
    <form action={action} className={ui.stack}>
      <FormError state={state} />
      <VideoFields categories={categories} />
      <DialogActions>
        <button type="button" className={ui.secondary} onClick={onCancel}>
          Cancel
        </button>
        <SubmitButton type="submit" className={ui.button}>
          Add video
        </SubmitButton>
      </DialogActions>
    </form>
  );
}

function VideoFields({
  categories,
  item,
}: {
  categories: Category[];
  item?: StaffLibraryItem;
}) {
  const id = useId();
  const [url, setUrl] = useState(item?.url ?? "");
  const [title, setTitle] = useState(item?.title ?? "");
  const [thumb, setThumb] = useState<string | null>(
    item?.video?.thumbnailUrl ?? null,
  );
  const [note, setNote] = useState("");
  const [looking, startLookup] = useTransition();
  const [lastLooked, setLastLooked] = useState(item?.url ?? "");

  function lookUp(value: string) {
    const clean = value.trim();
    if (!clean || clean === lastLooked) return;
    setLastLooked(clean);
    if (!parseVideoUrl(clean)) {
      setThumb(null);
      setNote("Paste a YouTube or Vimeo video link.");
      return;
    }
    setNote("Looking up the video…");
    startLookup(async () => {
      const r = await lookupLibraryVideoAction(clean);
      if (r.error) return setNote(r.error);
      setThumb(r.thumbnailUrl);
      if (r.title && (!title.trim() || title === item?.title))
        setTitle(r.title);
      setNote(
        r.title
          ? "Found it. Check the title."
          : "Couldn't read the video's title (it may be private). Type one in.",
      );
    });
  }

  return (
    <>
      <div className={ui.field}>
        <label className={ui.label} htmlFor={`${id}-url`}>
          YouTube or Vimeo link
        </label>
        <input
          id={`${id}-url`}
          name="url"
          type="url"
          inputMode="url"
          className={ui.input}
          placeholder=" "
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onBlur={(e) => lookUp(e.target.value)}
          onPaste={(e) => lookUp(e.clipboardData.getData("text"))}
          maxLength={2000}
          required
          aria-describedby={`${id}-url-note`}
        />
        <p id={`${id}-url-note`} className={ui.hint} aria-live="polite">
          {looking
            ? "Looking up the video…"
            : note ||
              "For example https://www.youtube.com/watch?v=… or https://vimeo.com/…"}
        </p>
      </div>
      {thumb ? (
        <div className={styles.preview}>
          {/* eslint-disable-next-line @next/next/no-img-element -- provider thumbnail */}
          <img src={thumb} alt="" referrerPolicy="no-referrer" />
          <span className={ui.hint}>
            Learners see this picture until they press play.
          </span>
        </div>
      ) : null}
      <DetailFields
        categories={categories}
        title={title}
        onTitle={setTitle}
        description={item?.description}
        categoryIds={item?.categoryIds}
      />
    </>
  );
}

// --- Add a link ----------------------------------------------------------------------------

function LinkForm({ categories, onCancel, onDone }: FormProps) {
  const [state, action] = useActionState(addLibraryLinkAction, {});
  useDone(state, onDone);
  return (
    <form action={action} className={ui.stack}>
      <FormError state={state} />
      <LinkUrlField />
      <DetailFields categories={categories} />
      <DialogActions>
        <button type="button" className={ui.secondary} onClick={onCancel}>
          Cancel
        </button>
        <SubmitButton type="submit" className={ui.button}>
          Add link
        </SubmitButton>
      </DialogActions>
    </form>
  );
}

function LinkUrlField({ value }: { value?: string | null }) {
  const id = useId();
  return (
    <div className={ui.field}>
      <label className={ui.label} htmlFor={`${id}-url`}>
        Web address
      </label>
      <input
        id={`${id}-url`}
        name="url"
        type="url"
        inputMode="url"
        className={ui.input}
        placeholder=" "
        defaultValue={value ?? ""}
        maxLength={2000}
        required
        aria-describedby={`${id}-url-hint`}
      />
      <p id={`${id}-url-hint`} className={ui.hint}>
        Starts with https://. For YouTube or Vimeo, use Add video so it plays in
        the Library.
      </p>
    </div>
  );
}

// --- Edit and delete ------------------------------------------------------------------------

function EditForm({
  item,
  categories,
  onCancel,
  onDone,
  uploadsOn,
}: FormProps & { item: StaffLibraryItem; uploadsOn: boolean }) {
  const [state, action] = useActionState(updateLibraryResourceAction, {});
  useDone(state, onDone);
  return (
    <form action={action} className={ui.stack}>
      <FormError state={state} />
      <input type="hidden" name="resourceId" value={item.id} />
      <PictureField item={item} uploadsOn={uploadsOn} />
      {item.kind === "video" ? (
        <VideoFields categories={categories} item={item} />
      ) : (
        <>
          {item.kind === "link" ? <LinkUrlField value={item.url} /> : null}
          {item.kind === "document" ? (
            <p className={ui.hint}>
              File: {item.fileName ?? item.title} ({item.meta}). To replace it,
              delete this item and add the new file.
            </p>
          ) : null}
          <DetailFields
            categories={categories}
            title={item.title}
            description={item.description}
            categoryIds={item.categoryIds}
          />
        </>
      )}
      <DialogActions>
        <button type="button" className={ui.secondary} onClick={onCancel}>
          Cancel
        </button>
        <SubmitButton type="submit" className={ui.button}>
          Save
        </SubmitButton>
      </DialogActions>
    </form>
  );
}

function DeleteForm({
  item,
  onCancel,
  onDone,
}: {
  item: StaffLibraryItem;
  onCancel: () => void;
  onDone: (m: string) => void;
}) {
  const [state, action] = useActionState(deleteLibraryResourceAction, {});
  useDone(state, onDone);
  return (
    <form action={action} className={ui.stack}>
      <FormError state={state} />
      <input type="hidden" name="resourceId" value={item.id} />
      <p>
        {item.kind === "document" ? "The file is deleted from storage. " : ""}
        Learners stop seeing it straight away
        {item.people > 0
          ? `, and its open counts (${people(item.people)}) are deleted too`
          : ""}
        . To take it down for a while instead, use Hide.
      </p>
      <DialogActions>
        <button type="button" className={ui.secondary} onClick={onCancel}>
          Cancel
        </button>
        <SubmitButton type="submit" className={ui.danger}>
          Delete
        </SubmitButton>
      </DialogActions>
    </form>
  );
}
