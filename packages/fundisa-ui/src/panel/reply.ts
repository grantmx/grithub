/**
 * Fundisa's reply format (spec "Skill-Gated AI Coding Partner", 2026-12-08,
 * Enforcement layer 3): the model answers with a fixed structure, the skill
 * gate checks every code block, and only then does the panel render it. The
 * panel renders this shape only, never raw model output.
 *
 * Until the chat route exists (spec AI-2), replies are placeholders built by
 * placeholderReply(), in this same shape, so the route can replace them
 * without UI changes (design.md §14, 2026-12-11).
 */

export type CodeLanguage = "html" | "css" | "javascript";

export type GatedCodeBlock = {
  language: CodeLanguage;
  code: string;
};

export type ReviewRequest = {
  /** The question Fundisa asks; never hints whether a mistake was planted. */
  prompt: string;
};

export type GatedReply = {
  /** Markdown; rendered without raw HTML. */
  explanation: string;
  code_blocks: GatedCodeBlock[];
  review_request?: ReviewRequest;
};

export type ChatMessage =
  | { id: string; from: "learner"; text: string }
  | { id: string; from: "fundisa"; reply: GatedReply; kind?: "transcript" };

/** Quick actions under the chat (AI Elements Suggestion). */
export const SUGGESTIONS = [
  "Give me a hint",
  "Explain this line",
  "Check my code",
] as const;

/** The narration transcript, shown as Fundisa's first message (it is Fundisa talking). */
export function transcriptMessage(transcript: string): ChatMessage {
  return {
    id: "transcript",
    from: "fundisa",
    kind: "transcript",
    reply: { explanation: transcript.trim(), code_blocks: [] },
  };
}

/** Stand-in reply until the chat route exists. Never echoes code back. */
export function placeholderReply(
  question: string,
  { editor = true }: { editor?: boolean } = {},
): GatedReply {
  const asked = question.trim().replace(/\s+/g, " ");
  const short = asked.length > 80 ? `${asked.slice(0, 77)}…` : asked;
  return {
    explanation:
      `I can't answer yet: my chat is still being connected. ` +
      `Soon I'll help with “${short}” right here. ` +
      (editor
        ? `Until then, try the lesson text, and practise in my editor.`
        : `Until then, everything you need is in the lesson text.`),
    code_blocks: [],
  };
}
