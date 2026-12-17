"use client";

import {
  CodeBlock,
  CodeBlockCopyButton,
} from "fundisa-ui/components/ai-elements/code-block";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "fundisa-ui/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "fundisa-ui/components/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "fundisa-ui/components/ai-elements/prompt-input";
import {
  Suggestion,
  Suggestions,
} from "fundisa-ui/components/ai-elements/suggestion";
import {
  WebPreview,
  WebPreviewBody,
  WebPreviewConsole,
} from "fundisa-ui/components/ai-elements/web-preview";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "fundisa-ui/components/ui/tabs";
import { cn } from "fundisa-ui/lib/utils";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CodeEditor } from "./CodeEditor";
import {
  type EditorFiles,
  FILE_NAMES,
  type FileName,
  parseSavedFiles,
  serialiseFiles,
  storageKey,
} from "./files";
import {
  type ConsoleEntry,
  buildPreviewDoc,
  readConsoleMessage,
} from "./preview";
import {
  type ChatMessage,
  type GatedReply,
  SUGGESTIONS,
  placeholderReply,
  transcriptMessage,
} from "./reply";

export type FundisaTab = "chat" | "editor";

export type FundisaPanelProps = {
  /** The narration transcript: Fundisa's first chat message. */
  transcript: string | null;
  /** Where the editor's files are kept in this browser, e.g. the lesson id. */
  storageScope: string;
  tab: FundisaTab;
  onTabChange: (tab: FundisaTab) => void;
  /**
   * Show the Editor tab (coding programmes on laptops). Without it the panel
   * is the chat alone: no tabs, no code suggestions (design.md §14, 2026-12-17).
   */
  editor?: boolean;
};

/** How long typing pauses before the preview reloads. */
const PREVIEW_DELAY_MS = 600;
const MAX_CONSOLE = 200;

/**
 * Fundisa's panel (design.md §14, 2026-12-11): tabs Chat · Editor, built from
 * AI Elements. Lives inside the orb's side drawer on lesson pages: the
 * Editor tab only on coding programmes on laptops, the chat everywhere.
 * Replies are placeholders until the chat route exists; they already use the
 * gated reply format, and the panel renders only that format.
 */
export function FundisaPanel({
  transcript,
  storageScope,
  tab,
  onTabChange,
  editor = true,
}: FundisaPanelProps) {
  if (!editor) {
    return (
      <div className="fundisa-root flex h-full min-h-0 flex-col">
        <ChatTab transcript={transcript} editor={false} />
      </div>
    );
  }
  return (
    <div className="fundisa-root flex h-full min-h-0 flex-col">
      <Tabs
        value={tab}
        onValueChange={(v) => onTabChange(v === "editor" ? "editor" : "chat")}
        className="flex min-h-0 flex-1 flex-col gap-0"
      >
        <TabsList className="mx-4 mb-2 self-start">
          <TabsTrigger value="chat">Chat</TabsTrigger>
          <TabsTrigger value="editor">Editor</TabsTrigger>
        </TabsList>
        <TabsContent value="chat" className="flex min-h-0 flex-1 flex-col">
          <ChatTab transcript={transcript} editor />
        </TabsContent>
        <TabsContent value="editor" className="flex min-h-0 flex-1 flex-col">
          <EditorTab storageScope={storageScope} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ---- Chat -------------------------------------------------------------------

function FundisaName() {
  return (
    <p className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
      Fundisa
      <span className="rounded-sm border px-1.5 py-px text-xs font-semibold leading-none">
        AI
      </span>
    </p>
  );
}

function Reply({ reply }: { reply: GatedReply }) {
  return (
    <>
      <MessageResponse skipHtml>{reply.explanation}</MessageResponse>
      {reply.code_blocks.map((b, i) => (
        <div key={i} className="flex flex-col gap-1">
          <CodeBlock code={b.code} language={b.language}>
            <CodeBlockCopyButton aria-label="Copy code" />
          </CodeBlock>
          <p className="text-xs text-muted-foreground">Written by Fundisa</p>
        </div>
      ))}
      {reply.review_request ? (
        <p className="font-semibold">{reply.review_request.prompt}</p>
      ) : null}
    </>
  );
}

function ChatTab({
  transcript,
  editor,
}: {
  transcript: string | null;
  editor: boolean;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    transcript ? [transcriptMessage(transcript)] : [],
  );
  const [text, setText] = useState("");
  const next = useRef(0);

  function ask(question: string) {
    const q = question.trim();
    if (!q) return;
    const n = (next.current += 1);
    setMessages((m) => [
      ...m,
      { id: `l${n}`, from: "learner", text: q },
      { id: `f${n}`, from: "fundisa", reply: placeholderReply(q, { editor }) },
    ]);
    setText("");
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="gap-6 px-4">
          {messages.map((m) =>
            m.from === "learner" ? (
              <Message key={m.id} from="user">
                <MessageContent>{m.text}</MessageContent>
              </Message>
            ) : (
              <Message
                key={m.id}
                from="assistant"
                id={m.kind === "transcript" ? "fundisa-transcript" : undefined}
              >
                <FundisaName />
                <MessageContent
                  className={cn(
                    m.kind === "transcript" && "whitespace-pre-line",
                  )}
                >
                  <Reply reply={m.reply} />
                </MessageContent>
              </Message>
            ),
          )}
        </ConversationContent>
        <ConversationScrollButton aria-label="Scroll to the newest message" />
      </Conversation>

      <div className="flex flex-col gap-2 border-t p-4">
        {/* The quick actions are about code: coding programmes only. */}
        {editor ? (
          <Suggestions>
            {SUGGESTIONS.map((s) => (
              <Suggestion key={s} suggestion={s} onClick={ask} />
            ))}
          </Suggestions>
        ) : null}
        <PromptInput onSubmit={(msg) => ask(msg.text)}>
          <PromptInputBody>
            <PromptInputTextarea
              aria-label="Message Fundisa"
              placeholder="Ask Fundisa about this lesson…"
              value={text}
              onChange={(e) => setText(e.currentTarget.value)}
            />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools />
            <PromptInputSubmit aria-label="Send" disabled={!text.trim()} />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}

// ---- Editor -----------------------------------------------------------------

function useSavedFiles(scope: string) {
  const key = storageKey(scope);
  const [files, setFiles] = useState<EditorFiles>(() =>
    parseSavedFiles(
      typeof window === "undefined" ? null : window.localStorage.getItem(key),
    ),
  );
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        window.localStorage.setItem(key, serialiseFiles(files));
      } catch {
        // Storage full or blocked: the code still works for this visit.
      }
    }, 300);
    return () => clearTimeout(t);
  }, [key, files]);
  return [files, setFiles] as const;
}

function EditorTab({ storageScope }: { storageScope: string }) {
  const [files, setFiles] = useSavedFiles(storageScope);
  const [open, setOpen] = useState<FileName>("index.html");
  const [shown, setShown] = useState(files);
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);
  const token = useId();
  const frame = useRef<HTMLIFrameElement>(null);

  // Reload the preview once typing pauses.
  useEffect(() => {
    const t = setTimeout(() => {
      setShown(files);
      setLogs([]); // a fresh run starts a fresh console
    }, PREVIEW_DELAY_MS);
    return () => clearTimeout(t);
  }, [files]);
  const doc = useMemo(() => buildPreviewDoc(shown, token), [shown, token]);

  // Console output from our own frame only.
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.source !== frame.current?.contentWindow) return;
      const entry = readConsoleMessage(e.data, token);
      if (entry) setLogs((l) => [...l, entry].slice(-MAX_CONSOLE));
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [token]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 px-4 pb-4">
      <div role="group" aria-label="Files" className="flex gap-1">
        {FILE_NAMES.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={open === name}
            onClick={() => setOpen(name)}
            className={cn(
              "rounded-md px-3 py-1 font-mono text-sm text-muted-foreground hover:bg-muted",
              open === name && "bg-muted font-semibold text-foreground",
            )}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-hidden rounded-lg border">
        <CodeEditor
          file={open}
          value={files[open]}
          onChange={(v) => setFiles((f) => ({ ...f, [open]: v }))}
        />
      </div>
      <WebPreview className="h-[45%] min-h-0 flex-none">
        <WebPreviewBody
          ref={frame}
          srcDoc={doc}
          title="Preview of your page"
          className="bg-white"
        />
        <WebPreviewConsole logs={logs} />
      </WebPreview>
    </div>
  );
}
