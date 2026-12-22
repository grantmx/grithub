import path from "node:path";
import type { NextConfig } from "next";
import {
  CROSS_SITE_IMAGE_PATHS,
  NO_STORE_PATHS,
  PRACTICE_HEADERS,
  PRACTICE_PATHS,
  SHARED_IMAGE_HEADERS,
  securityHeaders,
} from "./lib/securityHeaders";

// eslint-disable-next-line turbo/no-undeclared-env-vars -- NODE_ENV is set by Next itself
const dev = process.env.NODE_ENV !== "production";

const PDF_ASSETS = ["./public/fonts/*.ttf", "./public/brand/grithub-logo-horz.svg"];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Workspace packages ship TypeScript/JSX source; let Next compile them.
  transpilePackages: ["db", "fundisa-ui"],
  // Monorepo root (two levels up), so stray lockfiles elsewhere on a machine
  // can't change how workspace packages resolve.
  turbopack: { root: path.join(__dirname, "..", "..") },
  // The certificate and syllabus PDFs read their fonts and the logo from disk
  // (ADR-022). Vercel only bundles files it can trace, so list them per route:
  // the course page renders the syllabus to show its size, the route serves it.
  outputFileTracingIncludes: {
    "/certificates/[number]/pdf": PDF_ASSETS,
    "/learn/courses/[courseId]": PDF_ASSETS,
    "/learn/courses/[courseId]/syllabus": PDF_ASSETS,
  },
  // Server actions: same-origin only (Next's default Origin check) and a
  // 1 MB body cap, stated explicitly (CSV imports are the largest payload).
  // Course packages upload to /api/content-import instead (3.5 MB cap there).
  experimental: {
    serverActions: { bodySizeLimit: "1mb" },
  },
  // Course and bundle pages moved under /learn (design.md §14, 2026-12-15):
  // old shared links, syllabus PDFs and emails keep working.
  async redirects() {
    return [
      { source: "/courses/:id/:rest(cover|welcome|syllabus)", destination: "/learn/courses/:id/:rest", permanent: true },
      { source: "/courses/:id", destination: "/learn/courses/:id", permanent: true },
      { source: "/bundles/:id/cover", destination: "/learn/courses/bundles/:id/cover", permanent: true },
      { source: "/bundles/:id", destination: "/learn/courses/bundles/:id", permanent: true },
      // The catalogue moved from /learn/browse to /learn/courses, and bundles
      // under it (2026-12-16), so no folder in a course URL is empty.
      { source: "/learn/browse", destination: "/learn/courses", permanent: true },
      { source: "/learn/bundles", destination: "/learn/courses/bundles", permanent: true },
      { source: "/learn/bundles/:id/cover", destination: "/learn/courses/bundles/:id/cover", permanent: true },
      { source: "/learn/bundles/:id", destination: "/learn/courses/bundles/:id", permanent: true },
    ];
  },
  async headers() {
    // Assessment papers, results, replays, staff/admin views and evidence are
    // never stored by browsers or shared caches (no answer keys in caches).
    const noStore = [{ key: "Cache-Control", value: "private, no-store" }];
    return [
      { source: "/:path*", headers: securityHeaders({ dev }) },
      ...NO_STORE_PATHS.map((source) => ({ source, headers: noStore })),
      // Later entries win: covers are same-site so grithub.org.za can show them.
      ...CROSS_SITE_IMAGE_PATHS.map((source) => ({ source, headers: SHARED_IMAGE_HEADERS })),
      // The practice endpoint is called from other origins (ADR-027); its
      // responses are never cached and carry no cookies or credentials.
      ...PRACTICE_PATHS.map((source) => ({ source, headers: [...PRACTICE_HEADERS, ...noStore] })),
    ];
  },
};

export default nextConfig;
