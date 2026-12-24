export interface UserData {
    /** Canonical account key: verified email (or provider:pid fallback). Apps key data by this. */
    id: string;
    /** Provider's own user id (e.g. for Discord avatar URLs). */
    pid?: string;
    username: string;
    avatar: string | null;
    email?: string;
    email_verified?: boolean;
    provider: string;
}
interface AuthPlatform {
    token: string;
    user: UserData;
}
export interface AuthState {
    [provider: string]: AuthPlatform;
}
/**
 * Single auth state machine for every Reold app. One account, one
 * session, one provider at a time:
 *
 *   unknown    session not resolved yet -> render neither button
 *              (skeleton), never guess
 *   signed-out resolved, no session     -> render both buttons
 *   signed-in  resolved, session found  -> render only that
 *              provider's connected state, hide the other button
 *
 * Components key off authStatus, not currentUser alone, so a stale
 * cached user can never flash the wrong UI before /me resolves.
 */
export type AuthStatus = 'unknown' | 'signed-out' | 'signed-in';
export declare const authStatus: import("svelte/store").Writable<AuthStatus>;
export declare const authState: import("svelte/store").Writable<AuthState>;
export declare const currentUser: import("svelte/store").Readable<{
    provider: string;
    /** Canonical account key: verified email (or provider:pid fallback). Apps key data by this. */
    id: string;
    /** Provider's own user id (e.g. for Discord avatar URLs). */
    pid?: string;
    username: string;
    avatar: string | null;
    email?: string;
    email_verified?: boolean;
} | null>;
/**
 * Resolve the session exactly once (idempotent; safe to call from every
 * component mount). Cookie SSO is source of truth: signing in on any
 * *.reold.top app sets the .reold.top session cookie. Stored tokens are
 * only a fallback for origins where the cookie is not sent, and only
 * the first one that still verifies survives.
 */
export declare function initAuth(): Promise<void>;
/** Alias: components call this on mount so no consumer can forget. */
export declare const ensureAuth: typeof initAuth;
/** Process ?jwt=...&auth=... from the URL — redirect fallback when the popup was blocked */
export declare function processAuthFromUrl(): void;
/** Store credentials from a successful popup flow */
export declare function handlePopupAuth(token: string, user: UserData): void;
/** Log out (also clears the .reold.top session cookie) */
export declare function logout(_provider?: string): void;
export type AuthProvider = 'discord' | 'google';
/** Opens the provider auth popup and resolves when logged in, rejects if blocked/closed */
export declare function startAuthPopup(provider: AuthProvider): Promise<void>;
export declare function startDiscordAuthPopup(): Promise<void>;
export declare function startGoogleAuthPopup(): Promise<void>;
export {};
