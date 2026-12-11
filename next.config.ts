import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const isDevelopment = process.env.NODE_ENV === "development";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabase = supabaseUrl ? new URL(supabaseUrl).origin : "";
const maps = "https://tiles.openfreemap.org"; // its styles, tiles, fonts and icons

// Inline scripts have to be allowed: pages are prerendered, so they cannot
// contain a nonce, and Next.js puts their data in such scripts. Logging in with
// Google leaves the site by navigation, which a policy does not restrict.
const contentSecurityPolicy = [
  "default-src 'self'",
  // React needs eval() for error messages in development.
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabase} ${maps}`,
  "font-src 'self'",
  `connect-src 'self' ${supabase} ${maps}`,
  "worker-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = {
  "Content-Security-Policy": contentSecurityPolicy,
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "geolocation=(self), camera=(self), microphone=(), payment=(), usb=()",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY", // for browsers that do not know frame-ancestors
};

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  agentRules: false,
  poweredByHeader: false,
  // Pages named page.e2e.tsx exist only while the browser tests run.
  ...(process.env.TEST_PAGES && { pageExtensions: ["e2e.tsx", "tsx", "ts"] }),
  async headers() {
    const headers = Object.entries(securityHeaders).map(([key, value]) => ({ key, value }));
    return [{ source: "/:path*", headers }];
  },
  async rewrites() {
    // What the proxy leaves alone and no file or API route has, such as
    // /something.txt. [locale] would match it, and it has no 404 page.
    return {
      beforeFiles: [],
      afterFiles: [
        {
          source: "/:path((?!(?:ar|en)(?:/|$)|_next/|_vercel/).+)",
          destination: "/ar/not-found",
        },
      ],
      fallback: [],
    };
  },
  experimental: {
    agentUpgrade: false,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
