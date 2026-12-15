/** @type {import('next').NextConfig} */

// Sent with every page and API response. These are the browser-side
// protections that don't depend on any one page:
//  - no other site can show these pages inside a frame (stops click-jacking);
//  - browsers won't guess a file's type, so an upload can't run as a page;
//  - private links (appointment, card) aren't leaked to other sites in the
//    Referer header — only the bare domain is;
//  - camera, microphone and location are switched off;
//  - HTTPS only, for two years.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

module.exports = nextConfig;
