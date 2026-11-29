import { headers } from "next/headers";
import { getEnv } from "@/lib/env";
import { originFrom } from "@/lib/origin";

/** The public address of the app for this request, with no trailing slash. See `src/lib/origin.ts`. */
export async function siteOrigin(): Promise<string> {
  return originFrom(await headers(), getEnv().publicBaseUrl);
}
