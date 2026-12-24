# CONTEXT — reold-shared

Shared Svelte library for Reold web apps. So far: auth only.
Consumers import from GitHub (`github:reold/reold-shared#main`), `dist/` is
committed, so **rebuild + commit dist with every src change**
(`bun run build`).

## Auth architecture (2026-12-24)

- Backend: Cloudflare Worker `https://auth.reold.workers.dev`, the single
  sign-in source for all Reold apps. Source now lives in `auth-worker/`
  (previously deployed with no source in git — this is a reconstruction
  matching the live contract, plus Google; verify env/secret names against
  the live worker before first deploy from here).
- Providers: Discord (live) and Google (added 2026-12-24, needs worker
  deploy + Google console config, see below). Both are OAuth2
  authorization-code, popup-first with full-redirect fallback, and both
  mint the **same Reold JWT** (HS256):
  `{sub, username, avatar, email, email_verified, provider, iat, exp}`.
  `sub` = Discord user id / Google `sub`. `avatar` = Discord avatar hash
  (client builds CDN URL) / Google full picture URL.
- Client contract: `GET /{provider}?popup=1&origin=<app origin>`,
  callback `postMessage {type:'{provider}-auth', token, user}` from the
  auth origin, or redirect back with `?jwt=...&auth={provider}`;
  `GET /{provider}/me` with Bearer JWT verifies.
- Client state: `localStorage['auth'] = {[provider]: {token, user}}`,
  `currentUser` = first provider. `initAuth()` verifies **every** provider
  against its own `/{provider}/me` (before 2026-12-24 it hardcoded
  `/discord/me`, which would have broken Google).
- rserve's Google sign-in is separate/legacy: Google Identity Services
  redirect mode to its own worker (`/api/auth/google`), owner-only. The
  Google OAuth client already exists (client id in rserve `config.js`,
  public); reuse that client for the auth worker, just add the redirect URI.

## To make Google live (owner steps)

1. Google Cloud Console → APIs & Services → Credentials → the existing
   OAuth 2.0 Client (same one rserve uses) → Authorized redirect URIs: add
   `https://auth.reold.workers.dev/google/callback`. Note the client secret.
2. In `auth-worker/`: set secrets (never commit them):
   `wrangler secret put GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, and
   confirm existing `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`,
   `JWT_SECRET` match the live worker — **if JWT_SECRET differs, all
   existing Discord sessions invalidate on deploy**.
3. `wrangler deploy`, then test: `GET /google` 302s to Google,
   sign in from an allowlisted origin, `/google/me` returns the user.
4. Apps opt in by rendering `<GoogleSignin />` next to `<DiscordSignin />`.

## Security notes

- Popup target origin is allowlisted server-side (`ALLOWED_ORIGINS` var);
  tokens are never postMessaged to arbitrary origins.
- JWT in localStorage + redirect-fallback `?jwt=` are known tradeoffs
  (XSS-exfiltratable, URL leakage); popup flow avoids the URL. Logout is
  local-only, no server revocation.
