import { revalidatePath } from "next/cache";
import { AccessDeniedError } from "@/lib/server/auth";
import { ImportError } from "@/lib/server/contentImport";
import {
  type ImportState,
  MAX_UPLOAD_BYTES,
  runPackageImport,
} from "@/lib/server/contentImportRun";
import { InputError, file } from "@/lib/server/input";
import { getActor, getServerCtx } from "@/lib/server/request";
import type { ImportProgress } from "@/lib/contentImport/steps";

/**
 * POST /api/content-import (Staff → Import a course, design.md §14,
 * 2026-12-05): form fields `package` (the zip) and `mode` ("check" or
 * "import"). The response streams newline-delimited JSON so the page can show
 * each step as it happens:
 *   {"type":"progress", ...ImportProgress}
 *   {"type":"result", "state": ImportState}   (last line)
 *   {"type":"redirect", "to": "/account/passkeys?…"}   (passkey needed)
 * Route access (SDP admin or super admin, passkey) is checked by the proxy;
 * importPackage authorizes again. Same-origin only.
 */

type Line =
  | ({ type: "progress" } & ImportProgress)
  | { type: "result"; state: ImportState }
  | { type: "redirect"; to: string };

const PATH = "/staff/content-import";

export async function POST(request: Request): Promise<Response> {
  const ctx = await getServerCtx();
  // Cookies are SameSite=Lax already; refuse cross-site posts outright too.
  if (request.headers.get("origin") !== ctx.config.origin) {
    return Response.json({ error: "Bad origin." }, { status: 403 });
  }
  const actor = await getActor(ctx);
  if (!actor) return Response.json({ error: "Sign in again." }, { status: 401 });

  let form: FormData;
  let zip: Uint8Array;
  let mode: "check" | "import";
  try {
    form = await request.formData();
    mode = String(form.get("mode")) === "import" ? "import" : "check";
    zip = new Uint8Array(await file(form, "package", MAX_UPLOAD_BYTES).arrayBuffer());
  } catch (e) {
    const error = e instanceof InputError ? e.message : "Choose a course folder or a .zip first.";
    return Response.json({ type: "result", state: { stage: "upload", error } }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (line: Line) => controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      try {
        const state = await runPackageImport(ctx, actor, zip, mode, (p) => send({ type: "progress", ...p }));
        if (state.stage === "done") {
          revalidatePath("/admin/courses");
          revalidatePath("/staff/content-review");
        }
        send({ type: "result", state });
      } catch (e) {
        if (e instanceof AccessDeniedError) {
          send({
            type: "redirect",
            to: e.decision.result === "stepup" ? `/account/passkeys?required=1&next=${PATH}` : "/forbidden",
          });
        } else if (e instanceof ImportError) {
          send({ type: "result", state: { stage: "upload", error: e.message } });
        } else {
          // The cause stays in the server log; the page shows a plain message.
          // Drizzle's "Failed query" message carries the query parameters
          // (package text), so only the database's own message is logged for
          // those. Same pattern as the course-page save route.
          const err = e instanceof Error ? e : new Error(String(e));
          const detail =
            err.cause instanceof Error
              ? err.cause.message
              : err.message.startsWith("Failed query")
                ? "query failed"
                : err.message;
          console.error(`content import failed: ${err.constructor.name}: ${detail}`);
          send({ type: "result", state: { stage: "upload", error: "Something went wrong. Nothing was saved. Please try again." } });
        }
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      // Don't let proxies hold the stream back until it ends.
      "X-Accel-Buffering": "no",
    },
  });
}
