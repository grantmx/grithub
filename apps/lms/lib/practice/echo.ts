/**
 * The echo behind POST /post and GET /get: it sends back what the learner sent
 * so they can check their form or fetch() really sent the right data.
 * Uploaded files are never kept or returned: only name, type and size.
 */

export type EchoFile = { filename: string; contentType: string; bytes: number };

export type Echo = {
  method: string;
  url: string;
  args: Record<string, string | string[]>;
  headers: Record<string, string>;
  form: Record<string, string | string[]>;
  files: Record<string, EchoFile | EchoFile[]>;
  json: unknown;
  data: string;
};

export class EchoBodyError extends Error {}

/** Only these request headers are echoed. Never cookies or Authorization. */
const ECHOED_HEADERS = ["content-type", "content-length", "user-agent", "origin", "accept"] as const;

/** A repeated key becomes an array. Null prototype, so a key like "__proto__" is just a key. */
function add<T>(target: Record<string, T | T[]>, key: string, value: T): void {
  const have = target[key];
  if (have === undefined) target[key] = value;
  else target[key] = ([] as T[]).concat(have, value);
}

function dict<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

export async function buildEcho(req: Request, body: Uint8Array): Promise<Echo> {
  const url = new URL(req.url);
  const type = (req.headers.get("content-type") ?? "").toLowerCase();
  const text = () => new TextDecoder().decode(body);

  const out: Echo = {
    method: req.method,
    url: url.pathname + url.search,
    args: dict<string | string[]>(),
    headers: dict<string>(),
    form: dict<string | string[]>(),
    files: dict<EchoFile | EchoFile[]>(),
    json: null,
    data: "",
  };
  for (const [k, v] of url.searchParams) add(out.args, k, v);
  for (const name of ECHOED_HEADERS) out.headers[name] = req.headers.get(name) ?? "";
  if (req.headers.get("content-length") === null) out.headers["content-length"] = String(body.byteLength);

  if (type.startsWith("application/json")) {
    out.data = text();
    try {
      out.json = JSON.parse(out.data);
    } catch {
      throw new EchoBodyError("The body is not valid JSON");
    }
  } else if (type.startsWith("application/x-www-form-urlencoded")) {
    for (const [k, v] of new URLSearchParams(text())) add(out.form, k, v);
  } else if (type.startsWith("multipart/form-data")) {
    let form: FormData;
    try {
      form = await new Response(body as BodyInit, { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData();
    } catch {
      throw new EchoBodyError("The form data could not be read. Check the form's enctype.");
    }
    for (const [k, v] of form) {
      if (typeof v === "string") add(out.form, k, v);
      else add(out.files, k, { filename: v.name, contentType: v.type, bytes: v.size });
    }
  } else {
    out.data = text();
  }
  return out;
}
