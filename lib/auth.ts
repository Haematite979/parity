import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb, getEnv, type AppEnv } from "./db";
import * as schema from "./db/schema";

// OAuth sign-ups have no username form field; derive one from the profile.
function usernameBase(email?: string, name?: string): string {
  const source = (email?.split("@")[0] || name || "").toLowerCase();
  const cleaned = source.replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 16);
  return cleaned.length >= 3 ? cleaned : "debater";
}

async function generateUniqueUsername(email?: string, name?: string): Promise<string> {
  const base = usernameBase(email, name);
  const db = getDb();
  for (let attempt = 0; attempt < 8; attempt++) {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    const candidate = `${base}_${String(bytes[0] % 10000).padStart(4, "0")}`;
    const existing = await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.username, candidate))
      .limit(1);
    if (existing.length === 0) return candidate;
  }
  // Extremely unlikely: fall through and let the DB unique index decide.
  return `${base}_${Date.now().toString(36).slice(-5)}`.slice(0, 24);
}

// Social providers are enabled only when both credentials are set.
function socialProvidersFromEnv(env: AppEnv) {
  const google = env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET;
  const apple = env.APPLE_CLIENT_ID && env.APPLE_CLIENT_SECRET;
  return {
    ...(google
      ? { google: { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET! } }
      : {}),
    ...(apple
      ? {
          apple: {
            clientId: env.APPLE_CLIENT_ID!,
            clientSecret: env.APPLE_CLIENT_SECRET!,
            ...(env.APPLE_APP_BUNDLE_IDENTIFIER
              ? { appBundleIdentifier: env.APPLE_APP_BUNDLE_IDENTIFIER }
              : {}),
          },
        }
      : {}),
  };
}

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
    socialProviders: socialProvidersFromEnv(env),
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
        // `required` stays false so OAuth sign-ups (whose provider profile has
        // no username) pass better-auth's input parsing; the create hook below
        // requires it for email sign-ups and generates one for OAuth users.
        username: { type: "string", required: false, unique: true, input: true },
      },
    },
    advanced: { cookiePrefix: "war-room" },
    databaseHooks: {
      user: {
        create: {
          // better-auth's `unique: true` on additionalFields does not enforce
          // uniqueness -- validate format + availability here (the DB unique
          // index remains the final guard against races).
          before: async (
            userData: { id: string; username?: string; email?: string; name?: string },
            context?: { path?: string } | null
          ) => {
            // OAuth callbacks create the user without a username form field:
            // generate a unique handle from the provider profile.
            if (!userData.username && context?.path?.match(/^\/(?:oauth2\/)?callback\//)) {
              const username = await generateUniqueUsername(userData.email, userData.name);
              return { data: { ...userData, username } };
            }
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
