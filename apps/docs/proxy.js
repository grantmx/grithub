import { NextResponse } from "next/server";

// Password-protects the whole SOP site: pages, attached files and the search index.
// Set SOP_SITE_PASSWORD in the Vercel project. Any username is accepted.
export function proxy(request) {
  const password = process.env.SOP_SITE_PASSWORD;

  if (!password) {
    // Local development works without a password; a deployment never does.
    if (process.env.NODE_ENV !== "production") return NextResponse.next();
    return new NextResponse("Site password is not configured.", { status: 503 });
  }

  const [scheme, encoded] = (request.headers.get("authorization") || "").split(" ");
  if (scheme === "Basic" && encoded) {
    try {
      const decoded = atob(encoded);
      if (decoded.slice(decoded.indexOf(":") + 1) === password) return NextResponse.next();
    } catch {
      // Malformed header: fall through and ask again.
    }
  }

  return new NextResponse("Password required.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="GRIT Hub SOPs", charset="UTF-8"' },
  });
}
