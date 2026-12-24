import { writable, derived, get } from 'svelte/store';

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
export const authStatus = writable<AuthStatus>('unknown');

/* ---------- localStorage (cache only, never source of truth) ---------- */
function getAuthFromStorage(): AuthState {
	try {
		const raw = localStorage.getItem('auth');
		if (raw) return JSON.parse(raw);
	} catch {
		/* ignore */
	}
	return {};
}

function setAuthToStorage(state: AuthState) {
	try {
		localStorage.setItem('auth', JSON.stringify(state));
	} catch {
		/* ignore */
	}
}

/* ---------- store: at most ONE provider entry, ever ---------- */
export const authState = writable<AuthState>(getAuthFromStorage());

export const currentUser = derived([authState, authStatus], ([$auth, $status]) => {
	if ($status !== 'signed-in') return null;
	const providers = Object.keys($auth);
	if (providers.length === 0) return null;
	const primary = providers[0];
	return { ...$auth[primary].user, provider: primary };
});

authState.subscribe((state) => setAuthToStorage(state));

/** Replace any existing session wholesale: signing in via one provider
 *  evicts the other, so stale entries can never resurrect a button. */
function setSession(provider: string, token: string, user: UserData) {
	authState.set({ [provider]: { token, user: { ...user, provider } } });
	authStatus.set('signed-in');
}

function clearSession() {
	authState.set({});
	authStatus.set('signed-out');
}

/* ---------- helpers ---------- */
const AUTH_SERVER = 'https://auth.reold.top';
const ALLOWED_ORIGIN = 'https://auth.reold.top';

function decodeJwt(token: string): Record<string, unknown> | null {
	try {
		const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
		return JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '=')));
	} catch {
		return null;
	}
}

function userFromMe(user: Record<string, unknown>, provider: string): UserData {
	return {
		id: user.id as string,
		pid: user.pid as string | undefined,
		username: user.username as string,
		avatar: user.avatar as string | null,
		email: user.email as string | undefined,
		email_verified: user.email_verified as boolean | undefined,
		provider
	};
}

/* ---------- public API ---------- */

let initPromise: Promise<void> | null = null;

/**
 * Resolve the session exactly once (idempotent; safe to call from every
 * component mount). Cookie SSO is source of truth: signing in on any
 * *.reold.top app sets the .reold.top session cookie. Stored tokens are
 * only a fallback for origins where the cookie is not sent, and only
 * the first one that still verifies survives.
 */
export function initAuth(): Promise<void> {
	if (initPromise) return initPromise;
	initPromise = (async () => {
		if (get(authStatus) === 'signed-in') return;
		try {
			const res = await fetch(`${AUTH_SERVER}/me`, { credentials: 'include' });
			if (res.ok) {
				const user = await res.json();
				const provider = user.provider || 'google';
				setSession(provider, get(authState)[provider]?.token ?? '', userFromMe(user, provider));
				return;
			}
		} catch {
			/* offline: fall through to cached token check below */
		}
		// Cookie absent/rejected: verify stored tokens, keep at most one.
		const state = get(authState);
		for (const provider of Object.keys(state)) {
			const { token } = state[provider];
			if (!token) continue;
			try {
				const res = await fetch(`${AUTH_SERVER}/${provider}/me`, {
					headers: { Authorization: `Bearer ${token}` },
					credentials: 'include'
				});
				if (res.ok) {
					setSession(provider, token, userFromMe(await res.json(), provider));
					return;
				}
			} catch {
				// Network error, not a rejection: keep the cached session
				// rather than locking a signed-in user out offline.
				setSession(provider, token, state[provider].user);
				return;
			}
		}
		clearSession();
	})();
	return initPromise;
}

/** Alias: components call this on mount so no consumer can forget. */
export const ensureAuth = initAuth;

/** Process ?jwt=...&auth=... from the URL — redirect fallback when the popup was blocked */
export function processAuthFromUrl() {
	const params = new URLSearchParams(window.location.search);
	const jwt = params.get('jwt');
	const auth = params.get('auth');
	if (!jwt || !auth) return;
	window.history.replaceState({}, '', window.location.pathname);
	const decoded = decodeJwt(jwt);
	if (!decoded) return;
	setSession(auth, jwt, {
		id: decoded.sub as string,
		pid: decoded.pid as string | undefined,
		username: decoded.username as string,
		avatar: decoded.avatar as string | null,
		email: decoded.email as string | undefined,
		email_verified: decoded.email_verified as boolean | undefined,
		provider: auth
	});
}

/** Store credentials from a successful popup flow */
export function handlePopupAuth(token: string, user: UserData) {
	setSession(user.provider, token, user);
}

/** Log out (also clears the .reold.top session cookie) */
export function logout(_provider?: string) {
	clearSession();
	void fetch(`${AUTH_SERVER}/logout`, { credentials: 'include' }).catch(() => {});
}

export type AuthProvider = 'discord' | 'google';

/** Opens the provider auth popup and resolves when logged in, rejects if blocked/closed */
export function startAuthPopup(provider: AuthProvider): Promise<void> {
	return new Promise((resolve, reject) => {
		const origin = window.location.origin;
		const popupUrl = `${AUTH_SERVER}/${provider}?popup=1&origin=${encodeURIComponent(origin)}`;
		const popup = window.open(popupUrl, `${provider}-auth`, 'width=500,height=650');
		if (!popup) {
			window.location.href = `${AUTH_SERVER}/${provider}?return=${encodeURIComponent(window.location.href)}`;
			return reject(new Error('Popup blocked'));
		}
		const handleMessage = (event: MessageEvent) => {
			if (event.origin !== ALLOWED_ORIGIN) return;
			const data = event.data;
			if (data && data.type === `${provider}-auth` && data.token && data.user) {
				handlePopupAuth(data.token, { ...data.user, provider });
				popup.close();
				window.removeEventListener('message', handleMessage);
				clearInterval(checkClosed);
				resolve();
			}
		};
		window.addEventListener('message', handleMessage);
		const checkClosed = setInterval(() => {
			if (popup.closed) {
				window.removeEventListener('message', handleMessage);
				clearInterval(checkClosed);
				reject(new Error('Popup closed by user'));
			}
		}, 500);
	});
}

export function startDiscordAuthPopup(): Promise<void> {
	return startAuthPopup('discord');
}

export function startGoogleAuthPopup(): Promise<void> {
	return startAuthPopup('google');
}
