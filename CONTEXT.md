# CONTEXT — reold-shared

Shared Svelte library for Reold web apps. So far: auth only.
Consumers import from GitHub (`github:reold/reold-shared#main`), `dist/` is
committed, so **rebuild + commit dist with every src change**
(`bun run build`).

## Auth architecture (2026-12-24)

- Backend: Cloudflare Worker `https://auth.reold.top` (custom domain;
  `auth.reold.workers.dev` still serves as fallback), the single
  sign-in source for all Reold apps. Source lives in `auth-worker/`.
  Deployed 2026-12-24 via CF API with `keep_bindings: [secret_text]`
  so JWT_SECRET/Discord secrets were preserved.
- Providers: Discord and Google, both live 2026-12-24 (Google/Discord
  consoles have `https://auth.reold.top/{provider}/callback`; redirect
  URIs are host-derived, so workers.dev flow uses its own callback). Both are OAuth2
  authorization-code, popup-first with full-redirect fallback, and both
  mint the **same Reold JWT** (HS256):
  `{sub, username, avatar, email, email_verified, provider, iat, exp}`.
  `sub` = Discord user id / Google `sub`. `avatar` = Discord avatar hash
  (client builds CDN URL) / Google full picture URL.
- Client contract: `GET /{provider}?popup=1&origin=<app origin>`,
  callback `postMessage {type:'{provider}-auth', token, user}` from the
  auth origin, or `GET /{provider}?return=<allowlisted app URL>` redirect
  fallback landing back with `?jwt=...&auth={provider}` (return origin
  allowlist-checked server-side, never an open redirect).
  `GET /{provider}/me` and `GET /me` verify Bearer JWT **or** the
  `reold_session` cookie. Callback on *.reold.top sets that cookie
  `Domain=.reold.top; HttpOnly; Secure; SameSite=Lax` (value = Reold JWT)
  so all Reold apps share sign-in; `GET /logout` clears it.
- Client state: `localStorage['auth'] = {[provider]: {token, user}}`,
  `currentUser` = first provider. `initAuth()` verifies **every** provider
  against its own `/{provider}/me` (before 2026-12-24 it hardcoded
  `/discord/me`, which would have broken Google).
- rserve's Google sign-in is separate/legacy: Google Identity Services
  redirect mode to its own worker (`/api/auth/google`), owner-only. The
  Google OAuth client already exists (client id in rserve `config.js`,
  public); reuse that client for the auth worker, just add the redirect URI.

## Deploying the auth worker

- Secrets on the worker (names only): DISCORD_CLIENT_ID/SECRET,
  GOOGLE_CLIENT_SECRET, FRONTEND_URL, JWT_SECRET; plain vars:
  GOOGLE_CLIENT_ID, DISCORD_REDIRECT_URI
  (=https://auth.reold.top/discord/callback), ALLOWED_ORIGINS,
  DEFAULT_APP_ORIGIN, JWT_TTL_SECONDS.
- **Never deploy in a way that drops secret_text bindings** — losing
  JWT_SECRET invalidates all sessions. `wrangler deploy` preserves
  secrets; CF API uploads must use `keep_bindings: [secret_text]` and
  verify the new version's binding list before promoting it.
- Apps opt in by rendering `<GoogleSignin />` next to `<DiscordSignin />`.
  Both show signed out; signed in via one provider, the other component
  renders nothing (only the active provider's connected state shows).

## Security notes

- Popup target origin is allowlisted server-side (`ALLOWED_ORIGINS` var);
  tokens are never postMessaged to arbitrary origins.
- JWT in localStorage + redirect-fallback `?jwt=` are known tradeoffs
  (XSS-exfiltratable, URL leakage); popup flow avoids the URL. The
  reold_session cookie is HttpOnly. No server revocation (stateless).
