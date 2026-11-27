/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // better-sqlite3 is a native module: keep it out of the bundle and load it from node_modules.
  serverExternalPackages: ["better-sqlite3"],
};

export default nextConfig;
