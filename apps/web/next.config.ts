import type { NextConfig } from "next";
import { readFileSync } from "node:fs";

// Nomor versi tunggal: apps/web/package.json. Commit diisi otomatis oleh Vercel saat build.
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };
const commit = (process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GIT_COMMIT ?? "").slice(0, 7);

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: pkg.version, NEXT_PUBLIC_APP_COMMIT: commit },
  transpilePackages: ["@ps/shared"],
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  // Supabase migrations dibaca saat dev (PGlite); di Vercel pakai DATABASE_URL.
  outputFileTracingIncludes: { "/**": ["../../supabase/**/*"] },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
