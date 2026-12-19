/**
 * Better Auth server: Discord sign-in (BleachDex app, plus the Boundless app when configured).
 * Sessions are stored in MongoDB (MONGODB_URI) or Postgres (DATABASE_URL).
 */
import { betterAuth } from "better-auth";
import { bearer, genericOAuth } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { getCookie } from "@tanstack/react-start/server";
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { MongoClient } from "mongodb";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { ensureDbReady, getPglite } from "../db";
import { authLog } from "./login-diagnostics.server";
import { emailAndPasswordEnabled } from "./email-password";
import { pgliteDialect } from "./pglite-dialect";

// Kick (and share) PGLite bootstrap as soon as the auth server module loads.
// MongoDB (MONGODB_URI) takes priority; only boot PGLite when nothing else is set.
const mongoUri = process.env.MONGODB_URI?.trim() || undefined;
if (!mongoUri) void ensureDbReady();

/**
 * Preview secret must outlive module reloads: PGLite (and its session rows) is
 * stored on `globalThis`, so an HMR re-eval of this file must NOT mint a new
 * signing secret or every existing session becomes invalid mid-dev. Process
 * restart clears both the secret and PGLite together.
 */
const globalAuthRef = globalThis as typeof globalThis & {
  __devAuthSecret__?: string;
};
function devAuthSecret(): string {
  globalAuthRef.__devAuthSecret__ ??= randomBytes(32).toString("hex");
  return globalAuthRef.__devAuthSecret__;
}

/** Read an env var, treating empty/whitespace as unset. */
const env = (key: string): string | undefined => {
  const value = process.env[key]?.trim();
  return value ? value : undefined;
};

// Explicit off-switch. The deployer sets `VITE_AUTH_ENABLED=true` when it
// provisions auth; set it to "false" to force auth off everywhere (dev user).
const authDisabled = env("VITE_AUTH_ENABLED") === "false";


// Real Discord OAuth for THIS app, direct with Discord — no broker, no bot
// server, no ngrok. Create an app at https://discord.com/developers/applications,
// add redirect URI `${BETTER_AUTH_URL}/api/auth/callback/discord` (and the
// preview host's equivalent), then set DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET
// on this app (Vercel project env vars). Until both are set, the Discord
// button will fail to sign in but the rest of the site is unaffected.
const discordClientId = env("DISCORD_CLIENT_ID");
const discordClientSecret = env("DISCORD_CLIENT_SECRET");
export const discordConfigured = Boolean(discordClientId && discordClientSecret);

// Boundless has its own Discord application, so its login screen names the Boundless bot.
// Redirect URI to add in that app: `${BETTER_AUTH_URL}/api/auth/callback/boundless-discord`.
// Without these two variables the Boundless login falls back to the BleachDex Discord app above.
const boundlessDiscordId = env("BOUNDLESS_DISCORD_CLIENT_ID");
const boundlessDiscordSecret = env("BOUNDLESS_DISCORD_CLIENT_SECRET");
export const BOUNDLESS_PROVIDER_ID = "boundless-discord";
export const boundlessDiscordConfigured = Boolean(boundlessDiscordId && boundlessDiscordSecret);
/** True when Discord sign-in is configured and not switched off. */
export const authConfigured = !authDisabled && (discordConfigured || boundlessDiscordConfigured);
const boundlessDiscordProviders = boundlessDiscordConfigured
  ? [
      {
        providerId: BOUNDLESS_PROVIDER_ID,
        clientId: boundlessDiscordId as string,
        clientSecret: boundlessDiscordSecret as string,
        authorizationUrl: "https://discord.com/oauth2/authorize",
        tokenUrl: "https://discord.com/api/oauth2/token",
        scopes: ["identify", "email", "guilds"],
        getUserInfo: async (tokens: { accessToken?: string }) => {
          const res = await fetch("https://discord.com/api/v10/users/@me", { headers: { authorization: `Bearer ${tokens.accessToken}` } });
          if (!res.ok) return null;
          const u = (await res.json()) as { id: string; username: string; global_name?: string | null; avatar?: string | null; email?: string | null; verified?: boolean };
          // Same Discord id and e-mail rule as the BleachDex login, so both logins are one account.
          const ok = Boolean(u.email && u.verified);
          return {
            id: u.id,
            name: u.global_name || u.username,
            email: ok ? (u.email as string).toLowerCase() : `${u.id}@discord.bleachdex.invalid`,
            emailVerified: ok,
            image: u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png` : undefined,
          };
        },
      },
    ]
  : [];

// This app's own Better Auth origin (BETTER_AUTH_URL, else VITE_SITE_URL).
const SITE_URL_FALLBACK = "https://bleachdex.vercel.app";
const vercelProdHost = env("VERCEL_PROJECT_PRODUCTION_URL");
const explicitBaseURL =
  env("BETTER_AUTH_URL") ??
  // Self-hosted: if only the public site URL is set, use it so the Discord redirect_uri is never
  // guessed from the request host (which produced "Invalid OAuth2 redirect_uri").
  env("VITE_SITE_URL")?.replace(/\/+$/, "") ??
  (vercelProdHost ? `https://${vercelProdHost}` : undefined) ??
  (process.env.VERCEL ? SITE_URL_FALLBACK : undefined);
// Explicit `string[]` (not a readonly tuple) — Better Auth's DynamicBaseURLConfig
// requires a mutable `allowedHosts: string[]`.
// Local `npm run dev` (port 8080 contract). Browsers may send Origin as any of
// these for the same server — trusting only `localhost` rejects `127.0.0.1` and
// breaks email/password with "Invalid origin".
const LOCAL_DEV_ORIGINS: string[] = [
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://[::1]:8080",
];
const baseURL = explicitBaseURL ?? {
  // Include loopback hosts so dynamic baseURL resolves for local email/password
  // (not only the preview wildcard).
  allowedHosts: ["localhost", "127.0.0.1", "[::1]"],
  // `auto` → trust both http:// and https:// expansions of allowedHosts
  // (preview is https; local dev is http).
  protocol: "auto" as const,
  fallback: "http://localhost:8080",
};

// Origins Better Auth accepts on credentialed POSTs (sign-up/sign-in, etc.).
// Missing entries here surface as FORBIDDEN "Invalid origin".
const trustedOrigins: string[] = explicitBaseURL
  ? [explicitBaseURL, ...LOCAL_DEV_ORIGINS]
  : [...LOCAL_DEV_ORIGINS];

const databaseUrl = env("DATABASE_URL");


// Real Postgres when `DATABASE_URL` is set (deployed apps), else the app's
// embedded PGLite (preview) via a Kysely dialect — so Better Auth persists to the
// SAME DB as app data, including email/password users. Both use the Better Auth
// schema from `migrations/auth/0001_auth.sql`, copied into `migrations/` when
// the app turns sign-in on.
const globalMongo = globalThis as typeof globalThis & {
  __bleachdexAuthMongo__?: MongoClient;
};
function mongoDatabase(uri: string) {
  // Reuse one client across serverless invocations; `db()` uses the database
  // name in the URI (same one the /api/catalog route reads from).
  //
  // `serverSelectionTimeoutMS` is lowered from the driver's 30s default: if
  // Atlas is unreachable (network access list, wrong URI, cluster paused) we
  // want that to surface as a normal "couldn't sign in, try again" within a
  // few seconds — not a half-minute hang on every login/logout click. It
  // does NOT change how long a *successful* connection takes; if login and
  // logout are consistently slow (several seconds) even when they do
  // succeed, that's the Atlas round trip itself — most often the cluster
  // region being far from Vercel's function region, or a free-tier (M0)
  // cluster, both of which add real network latency on every request rather
  // than just the first one.
  globalMongo.__bleachdexAuthMongo__ ??= new MongoClient(uri, {
    serverSelectionTimeoutMS: 8_000,
  });
  return mongodbAdapter(globalMongo.__bleachdexAuthMongo__.db());
}

const database = mongoUri
  ? mongoDatabase(mongoUri)
  : databaseUrl
    ? new Pool({ connectionString: databaseUrl })
    : { dialect: pgliteDialect(() => getPglite()), type: "postgres" as const };

/** Session token cookie name — also read by the live-preview popup completion page. */
export const SESSION_TOKEN_COOKIE = "__Host-site-auth.session_token";

const oauthPlugin = boundlessDiscordConfigured ? genericOAuth({ config: boundlessDiscordProviders }) : null;

/**
 * `tanstackStartCookies()` copies Set-Cookie into TanStack's response store. This app serves
 * `/api/auth/*` from a Nitro route (outside TanStack's request context), where that copy can
 * throw — which turns a finished Discord callback into a 500 with NO session cookie (the
 * "came back from Discord but I'm not logged in" symptom). The real Set-Cookie headers already
 * travel on the Response, so a failure here must never abort the request.
 */
function safeTanstackStartCookies() {
  const base = tanstackStartCookies();
  return {
    ...base,
    hooks: {
      after: base.hooks.after.map((hook) => ({
        ...hook,
        handler: async (ctx: never) => {
          try {
            return await (hook.handler as (c: never) => Promise<unknown>)(ctx);
          } catch (err) {
            console.warn("[auth] tanstackStartCookies skipped:", err instanceof Error ? err.message : err);
            return undefined;
          }
        },
      })),
    },
  } as unknown as typeof base;
}

if (process.env.NODE_ENV === "production" && !env("BETTER_AUTH_SECRET")) {
  console.error(
    "[auth] BETTER_AUTH_SECRET is not set: a random secret is used per process, so every login " +
      "is lost on each restart/deploy. Set it in /root/web_data/.env (openssl rand -base64 32).",
  );
}

export const auth = betterAuth({
  baseURL,
  // Keeps the real reason behind a vague `?error=invalid_code` (see login-diagnostics.server.ts).
  logger: { level: "warn", log: authLog },
  // Deployed apps inject BETTER_AUTH_SECRET. Preview: process-stable secret on
  // globalThis so HMR doesn't invalidate PGLite-backed sessions (see above).
  secret: env("BETTER_AUTH_SECRET") ?? devAuthSecret(),
  database,

  // Direct Discord sign-in (native Better Auth provider — not the Discord bot's own server). Discord redirects straight back to this
  // app's own `/api/auth/callback/discord`, same-origin, no ngrok involved.
  socialProviders: discordConfigured
    ? {
        discord: {
          clientId: discordClientId as string,
          clientSecret: discordClientSecret as string,
          scope: ["identify", "email", "guilds"],
          // Discord accounts made with a phone number (or with an unverified e-mail) come back
          // with no usable e-mail, and Better Auth then aborts the login with
          // `email_not_found` / `account_not_linked` and bounces the visitor back signed out.
          // Key those accounts by their Discord id instead; the e-mail is never used by the site.
          mapProfileToUser: (profile: { id: string; email?: string | null; verified?: boolean }) => ({
            email:
              profile.email && profile.verified
                ? profile.email.toLowerCase()
                : `${profile.id}@discord.bleachdex.invalid`,
            emailVerified: Boolean(profile.email && profile.verified),
          }),
        },
      }
    : undefined,

  // CSRF / origin check for credentialed auth POSTs (email sign-up/sign-in, …).
  // See `trustedOrigins` construction above — must cover live preview hosts AND
  // local loopback variants, or clients get "Invalid origin".
  trustedOrigins,

  // Encrypt broker-issued OAuth tokens at rest, and treat the broker's upstreams
  // as trusted first-party identities. The broker owns identity and X emails are
  // synthetic/unverified, so WITHOUT this a login can fail with
  // `account_not_linked` (Better Auth refuses to attach an untrusted, unverified
  // identity to an existing user). Google and X carry DISTINCT emails, so this
  // never merges them into one user — they stay separate identities.
  account: {
    encryptOAuthTokens: true,
    accountLinking: {
      enabled: true,
      trustedProviders: [
        BOUNDLESS_PROVIDER_ID,
      ],
      // X's synthetic email is never "verified", so don't gate linking on the
      // local user's email-verified state.
      requireLocalEmailVerified: false,
    },
  },

  // Cache the session in the short-lived signed `session_data` cookie so reads
  // (incl. the client's `/get-session`) skip the DB — this shrinks the "loading"
  // window and reduces auth flicker. See the `auth` skill for the full
  // flicker-prevention guidance (gate on `isPending`; SSR the session).
  session: { cookieCache: { enabled: true, maxAge: 300 } },

  // Local email/password — toggled only via `./email-password` (not a plugin).
  ...(emailAndPasswordEnabled ? { emailAndPassword: { enabled: true } } : {}),

  // `__Host-` prefixed cookies: the browser REFUSES any same-named cookie that
  // carries a `Domain` attribute, so a cookie from a sibling subdomain cannot be tossed onto this app. `__Host-` requires Secure +
  // Path=/ + no Domain; Better Auth otherwise uses `__Secure-` (which permits
  // Domain), so we drop its auto prefix (`useSecureCookies: false`) and set
  // Secure + the names ourselves. (Browsers allow Secure cookies on
  // `http://localhost`, so local dev still works.)
  advanced: {
    useSecureCookies: false,
    defaultCookieAttributes: { secure: true, sameSite: "lax", path: "/" },
    cookies: {
      session_token: { name: SESSION_TOKEN_COOKIE },
      session_data: { name: "__Host-site-auth.session_data" },
      account_data: { name: "__Host-site-auth.account_data" },
      dont_remember: { name: "__Host-site-auth.dont_remember" },
    },
  },

  plugins: [
    // One genericOAuth provider per upstream (when auth is on), all federating
    // to the broker with the SAME client and differing only by the `idp` hint.
    ...(oauthPlugin ? [oauthPlugin] : []),

    // Accept `Authorization: Bearer <session-token>` as an alternative to the
    // cookie. Needed for the LIVE PREVIEW: the app runs in an embedded iframe
    // where cookies are partitioned, so after popup sign-in it authenticates with
    // a bearer token instead (see `client.ts` / the `auth` skill). The hook only
    // fires when an Authorization header is present, so the cookie path
    // (deployed apps) is unaffected.
    bearer(),

    // Bridges Better Auth's Set-Cookie into TanStack Start responses. MUST be
    // last so it runs after every other plugin's hooks.
    safeTanstackStartCookies(),
  ],
});

export function readSessionToken(): string | null {
  return getCookie(SESSION_TOKEN_COOKIE) ?? null;
}

// Re-exported for convenience; the array lives in the dependency-free
// `providers.ts` so the client can import it too.
