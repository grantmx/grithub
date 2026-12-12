"use client";

import { Button } from "fundisa-ui/components/ui/button";
import { cn } from "fundisa-ui/lib/utils";
import { CheckIcon, CopyIcon } from "lucide-react";
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import {
  type ComponentProps,
  createContext,
  Fragment,
  type HTMLAttributes,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";
import { jsx, jsxs } from "react/jsx-runtime";
import type { BundledLanguage, ShikiTransformer } from "shiki";

type CodeBlockProps = HTMLAttributes<HTMLDivElement> & {
  code: string;
  language: BundledLanguage;
  showLineNumbers?: boolean;
};

type CodeBlockContextType = {
  code: string;
};

const CodeBlockContext = createContext<CodeBlockContextType>({
  code: "",
});

const lineNumberTransformer: ShikiTransformer = {
  name: "line-numbers",
  line(node, line) {
    node.children.unshift({
      type: "element",
      tagName: "span",
      properties: {
        className: [
          "inline-block",
          "min-w-10",
          "mr-4",
          "text-right",
          "select-none",
          "text-muted-foreground",
        ],
      },
      children: [{ type: "text", value: String(line) }],
    });
  },
};

/**
 * LMS change (2026-12-11): shiki's output is turned into React elements
 * (codeToHast + toJsxRuntime) instead of injected as HTML, so the panel keeps
 * the LMS rule "never render raw HTML" (apps/lms/test/securityHeaders.test.ts).
 * shiki itself loads only when the first code block appears.
 */
export async function highlightCode(
  code: string,
  language: BundledLanguage,
  showLineNumbers = false
): Promise<[ReactNode, ReactNode]> {
  const { codeToHast } = await import("shiki");
  const transformers: ShikiTransformer[] = showLineNumbers
    ? [lineNumberTransformer]
    : [];
  const render = async (theme: "one-light" | "one-dark-pro") =>
    toJsxRuntime(await codeToHast(code, { lang: language, theme, transformers }), {
      Fragment,
      jsx,
      jsxs,
    });
  return await Promise.all([render("one-light"), render("one-dark-pro")]);
}

export const CodeBlock = ({
  code,
  language,
  showLineNumbers = false,
  className,
  children,
  ...props
}: CodeBlockProps) => {
  const [light, setLight] = useState<ReactNode>(null);
  const [dark, setDark] = useState<ReactNode>(null);

  useEffect(() => {
    let live = true;
    highlightCode(code, language, showLineNumbers)
      .then(([l, d]) => {
        if (!live) return;
        setLight(l);
        setDark(d);
      })
      .catch(() => undefined); // unhighlighted fallback below stays
    return () => {
      live = false;
    };
  }, [code, language, showLineNumbers]);

  const plain = (
    <pre>
      <code>{code}</code>
    </pre>
  );
  const box =
    "overflow-auto [&>pre]:m-0 [&>pre]:bg-background! [&>pre]:p-4 [&>pre]:text-foreground! [&>pre]:text-sm [&_code]:font-mono [&_code]:text-sm";

  return (
    <CodeBlockContext.Provider value={{ code }}>
      <div
        className={cn(
          "group relative w-full overflow-hidden rounded-md border bg-background text-foreground",
          className
        )}
        {...props}
      >
        <div className="relative">
          <div className={cn(box, "dark:hidden")}>{light ?? plain}</div>
          <div className={cn(box, "hidden dark:block")}>{dark ?? plain}</div>
          {children && (
            <div className="absolute top-2 right-2 flex items-center gap-2">
              {children}
            </div>
          )}
        </div>
      </div>
    </CodeBlockContext.Provider>
  );
};

export type CodeBlockCopyButtonProps = ComponentProps<typeof Button> & {
  onCopy?: () => void;
  onError?: (error: Error) => void;
  timeout?: number;
};

export const CodeBlockCopyButton = ({
  onCopy,
  onError,
  timeout = 2000,
  children,
  className,
  ...props
}: CodeBlockCopyButtonProps) => {
  const [isCopied, setIsCopied] = useState(false);
  const { code } = useContext(CodeBlockContext);

  const copyToClipboard = async () => {
    if (typeof window === "undefined" || !navigator?.clipboard?.writeText) {
      onError?.(new Error("Clipboard API not available"));
      return;
    }

    try {
      await navigator.clipboard.writeText(code);
      setIsCopied(true);
      onCopy?.();
      setTimeout(() => setIsCopied(false), timeout);
    } catch (error) {
      onError?.(error as Error);
    }
  };

  const Icon = isCopied ? CheckIcon : CopyIcon;

  return (
    <Button
      className={cn("shrink-0", className)}
      onClick={copyToClipboard}
      size="icon"
      variant="ghost"
      {...props}
    >
      {children ?? <Icon size={14} />}
    </Button>
  );
};
