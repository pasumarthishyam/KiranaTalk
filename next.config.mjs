/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // better-sqlite3 is a native module: keep it out of the bundle and load it from node_modules.
  serverExternalPackages: ["better-sqlite3"],
  experimental: {
    // Voice notes and call recordings are uploaded through route handlers (limit 25 MB, spec 7.2).
    serverActions: { bodySizeLimit: "26mb" },
  },
};

export default nextConfig;
