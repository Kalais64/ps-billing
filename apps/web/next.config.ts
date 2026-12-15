import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
        ],
      },
    ];
  },
};

export default nextConfig;
