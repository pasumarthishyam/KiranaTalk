/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // better-sqlite3 is a native module: keep it out of the bundle and load it from node_modules.
  serverExternalPackages: ["better-sqlite3"],
  // Every client gets <title> and the description inside <head>, never streamed in after the
  // body: a crawler or an AI agent that reads the page without running JavaScript sees them.
  htmlLimitedBots: /.*/,
  // Dev only: let phones reach `next dev` through an ngrok HTTPS tunnel (mic and share need HTTPS).
  allowedDevOrigins: ["*.ngrok-free.app", "*.ngrok-free.dev", "*.ngrok.app"],
};

export default nextConfig;
