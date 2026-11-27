/**
 * Next.js calls `register` once when the server starts. Migrations and the demo seed run here,
 * so `docker compose up` on an empty volume ends with a ready database and no manual step.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // `next build` must never need a database file.
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { migrateAndSeed } = await import("./db/bootstrap");
  migrateAndSeed();
}
