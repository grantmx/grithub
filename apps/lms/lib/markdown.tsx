import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import clsx from "clsx";
import { CopyCode } from "@/components/CopyCode";
import styles from "./markdown.module.css";
import { CALLOUTS, parseMarkdown, safeUrl } from "./markdownParse";

export { type MarkdownIssue, parseMarkdown, safeUrl, validateMarkdown } from "./markdownParse";

/**
 * Safe Markdown-subset renderer for section text (design-gate decision:
 * Markdown, no raw HTML). It builds React elements directly; nothing is ever
 * injected as HTML, so markup in the source is shown as text.
 *
 * Supported: ## / ### / #### headings (# is treated as ##, because the section
 * title is the page's h1), paragraphs, - and 1. lists, **bold**, *italic*,
 * `code`, [links](https://… or /…), images on their own line ![alt](src)
 * (alt text REQUIRED), fenced ``` code blocks, callouts > [!NOTE] / [!TIP] /
 * [!WARNING] / [!IMPORTANT] / [!CAUTION], plain > quotes, GFM | tables |
 * (header row, |---| line, optional :--: alignment), and --- rules.
 */


// Inline: `code`, **bold**, *italic*, [text](url). Everything else is text.
const INLINE =
  /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(\[[^\]]+\]\([^)\s]+\))/g;

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(INLINE)) {
    const start = m.index ?? 0;
    if (start > last) out.push(text.slice(last, start));
    const token = m[0];
    const key = `${keyPrefix}-${n++}`;
    if (m[1]) {
      out.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else if (m[2]) {
      out.push(
        <strong key={key}>{renderInline(token.slice(2, -2), key)}</strong>,
      );
    } else if (m[3]) {
      out.push(<em key={key}>{renderInline(token.slice(1, -1), key)}</em>);
    } else {
      const link = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)!;
      const href = safeUrl(link[2]!);
      if (href) {
        const external = href.startsWith("https://");
        out.push(
          <Link
            key={key}
            href={href}
            {...(external
              ? { rel: "noopener noreferrer", target: "_blank" }
              : {})}
          >
            {renderInline(link[1]!, key)}
            {external ? (
              <span className={styles.srOnly}> (opens in a new tab)</span>
            ) : null}
          </Link>,
        );
      } else {
        out.push(link[1]!); // unsafe URL: keep only the text
      }
    }
    last = start + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

export function Markdown({ source }: { source: string }) {
  const blocks = parseMarkdown(source);
  return (
    <div className={styles.prose}>
      {blocks.map((b, i) => {
        const key = `b${i}`;
        switch (b.type) {
          case "heading": {
            const Tag = `h${b.level}` as "h2" | "h3" | "h4";
            return (
              <Tag key={key} id={slug(b.text)}>
                {renderInline(b.text, key)}
              </Tag>
            );
          }
          case "paragraph":
            return <p key={key}>{renderInline(b.text, key)}</p>;
          case "list": {
            const Tag = b.ordered ? "ol" : "ul";
            return (
              <Tag key={key}>
                {b.items.map((item, j) => (
                  <li key={`${key}-${j}`}>
                    {renderInline(item, `${key}-${j}`)}
                  </li>
                ))}
              </Tag>
            );
          }
          case "code":
            return (
              <CopyCode
                key={key}
                text={b.code}
                className={styles.code}
                label={b.lang ? `${b.lang} code` : "Code"}
                buttonLabel="Copy code"
              >
                <code>{b.code}</code>
              </CopyCode>
            );
          case "image": {
            const src = safeUrl(b.src, { images: true });
            if (!b.alt || !src) {
              // Never show an image without a description (WCAG 1.1.1).
              return (
                <p key={key} className={styles.missing}>
                  [Image not shown: it needs a description.]
                </p>
              );
            }
            return (
              <figure key={key} className={styles.figure}>
                <Image unoptimized width={0} height={0} style={{ width: "auto", height: "auto" }} src={src} alt={b.alt} loading="lazy" decoding="async" />
              </figure>
            );
          }
          case "callout":
            return (
              <aside
                key={key}
                className={clsx(styles.callout, styles[b.kind.toLowerCase()])}
                role="note"
              >
                <p className={styles.calloutTitle}>{CALLOUTS[b.kind]}</p>
                {b.lines
                  .join("\n")
                  .split(/\n\s*\n/)
                  .filter((p) => p.trim())
                  .map((p, j) => (
                    <p key={`${key}-${j}`}>
                      {renderInline(p.replace(/\n/g, " "), `${key}-${j}`)}
                    </p>
                  ))}
              </aside>
            );
          case "quote":
            return (
              <blockquote key={key}>
                {renderInline(b.lines.join(" "), key)}
              </blockquote>
            );
          case "table":
            return (
              // Wide tables scroll sideways; the wrapper is focusable so
              // keyboard users can scroll it too (WCAG 2.1.1).
              <div
                key={key}
                className={styles.tableWrap}
                role="region"
                aria-label="Table"
                tabIndex={0}
              >
                <table className={styles.table}>
                  <thead>
                    <tr>
                      {b.header.map((h, c) => (
                        <th
                          key={`${key}-h${c}`}
                          scope="col"
                          style={b.align[c] ? { textAlign: b.align[c]! } : undefined}
                        >
                          {renderInline(h, `${key}-h${c}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((row, r) => (
                      <tr key={`${key}-r${r}`}>
                        {row.map((cell, c) => (
                          <td
                            key={`${key}-r${r}-${c}`}
                            style={b.align[c] ? { textAlign: b.align[c]! } : undefined}
                          >
                            {renderInline(cell, `${key}-r${r}-${c}`)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "rule":
            return <hr key={key} />;
        }
      })}
    </div>
  );
}
