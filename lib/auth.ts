import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb, getEnv } from "./db";
import * as schema from "./db/schema";

export function originFromRequest(request: Request): string {
  // OpenNext normalizes request.url inside the Worker, so the Origin/Host
  // headers are the source of truth for the client-facing origin.
  const origin = request.headers.get("origin");
  if (origin) return origin;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) {
    const proto = request.headers.get("x-forwarded-proto") ?? "http";
    return `${proto}://${host}`;
  }
  return new URL(request.url).origin;
}

export async function originFromHeaders(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.includes("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export function getAuth(origin?: string) {
  const env = getEnv();
  // Production MUST pin BETTER_AUTH_URL (wrangler secret): it anchors the CSRF
  // origin check. Unset in dev -> the request's own origin is used so the same
  // build serves next dev (3000), wrangler dev (8787) and any preview URL.
  const requestOrigin = origin ?? "http://localhost:3000";
  const baseURL = env.BETTER_AUTH_URL ?? requestOrigin;
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET ?? "dev-insecure-secret-0123456789abcdef-change-me",
    baseURL,
    trustedOrigins: [...new Set([baseURL, requestOrigin].filter(Boolean))],
    database: drizzleAdapter(getDb(), { provider: "sqlite", schema }),
    emailAndPassword: { enabled: true },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: {
        // override better-auth's hardcoded 3/10s credential-path rule with a
        // cap that still throttles brute force but lets two humans + tests flow
        "/sign-up/email": { window: 10, max: 10 },
        "/sign-in/email": { window: 10, max: 10 },
      },
    },
    user: {
      additionalFields: {
        username: { type: "string", required: true, unique: true, input: true },
      },
    },
    advanced: { cookiePrefix: "war-room" },
    databaseHooks: {
      user: {
        create: {
          // better-auth's `unique: true` on additionalFields does not enforce
          // uniqueness -- validate format + availability here (the DB unique
          // index remains the final guard against races).
          before: async (userData: { id: string; username?: string }) => {
            const username = userData.username;
            if (!username || !/^[a-z0-9_]{3,24}$/.test(username)) {
              throw new APIError("BAD_REQUEST", {
                message: "Username must be 3-24 characters: a-z, 0-9, underscore",
              });
            }
            const db = getDb();
            const existing = await db
              .select({ id: schema.user.id })
              .from(schema.user)
              .where(eq(schema.user.username, username))
              .limit(1);
            if (existing.length > 0) {
              throw new APIError("BAD_REQUEST", { message: "Username already taken" });
            }
          },
        },
      },
    },
  });
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  username: string;
}

export async function getSessionUser(request: Request): Promise<SessionUser | null> {
  const session = await getAuth(originFromRequest(request)).api.getSession({
    headers: request.headers,
  });
  if (!session?.user) return null;
  const u = session.user as typeof session.user & { username?: string };
  return { id: u.id, email: u.email, name: u.name, username: u.username ?? "" };
}

export async function getSessionUserFromHeaders(): Promise<SessionUser | null> {
  const session = await getAuth(await originFromHeaders())
    .api.getSession({ headers: await headers() })
    .catch(() => null);
  if (!session?.user) return null;
  const u = session.user as typeof session.user & { username?: string };
  return { id: u.id, email: u.email, name: u.name, username: u.username ?? "" };
}
