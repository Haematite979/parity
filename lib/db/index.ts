import { drizzle } from "drizzle-orm/d1";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import * as schema from "./schema";

export type Db = ReturnType<typeof drizzle>;

/** Minimal structural types for the Workers bindings we use, so app code
 *  type-checks under Next's tsconfig without @cloudflare/workers-types. */
export interface DoNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}

export interface AppEnv {
  DB: Parameters<typeof drizzle>[0];
  ROOM_DO: DoNamespace;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  APPLE_CLIENT_ID?: string;
  APPLE_CLIENT_SECRET?: string;
  APPLE_APP_BUNDLE_IDENTIFIER?: string;
  LLM_PROVIDER?: string;
  LLM_API_BASE?: string;
  LLM_API_KEY?: string;
  LLM_MODEL?: string;
  SEARCH_PROVIDER?: string;
  SEARCH_API_KEY?: string;
  DEV_TOOLS?: string;
}

export function getEnv(): AppEnv {
  const { env } = getCloudflareContext();
  return env as unknown as AppEnv;
}

/** No { schema } mapping on purpose: we don't use drizzle's relational API,
 *  and it has known field-mapping recursion issues with joins. App code does
 *  flat selects + JS merges instead (our per-room data is tiny). */
export function getDb(): Db {
  return drizzle(getEnv().DB);
}

export { schema };
