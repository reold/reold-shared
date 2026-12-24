// Reold auth worker — single sign-in source for all Reold apps.
// Providers: Discord + Google (OAuth2 authorization-code, popup or redirect).
// Issues one Reold JWT (HS256) regardless of provider:
//   { sub, pid, username, avatar, email, email_verified, provider, iat, exp }
// Identity is email-canonical: providers map to email, email maps to
// app-held databases. sub = verified email (lowercase), so Google and
// Discord with the same verified email are the same Reold account and
// apps key their data by sub/email. pid keeps the provider's own id
// (Discord avatar URLs need it). Unverified/missing email never merges:
// sub falls back to "{provider}:{pid}".
// avatar: Discord avatar hash (client builds CDN URL), Google full picture URL.
//
// Routes (contract the reold-shared client already speaks):
//   GET /{provider}?popup=1&origin=<app origin>  -> 302 to provider
//   GET /{provider}?return=<allowlisted app URL> -> 302 (redirect fallback)
//   GET /{provider}/callback?code&state          -> popup postMessage page,
//        or 302 back to return URL with ?jwt=...&auth={provider}
//   GET /{provider}/me  (Bearer JWT or reold_session cookie) -> user / 401
// On *.reold.top the callback also sets a Domain=.reold.top HttpOnly
// reold_session cookie (the Reold JWT) so every Reold app shares sign-in.
//
// Env (wrangler secret put ...): DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET,
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, JWT_SECRET
// Env vars: ALLOWED_ORIGINS (comma-separated app origins allowed to receive
//   tokens via popup/redirect), DEFAULT_APP_ORIGIN (redirect-fallback target),
//   JWT_TTL_SECONDS (default 2592000 = 30d)

const PROVIDERS = {
	discord: {
		authorize: 'https://discord.com/api/oauth2/authorize',
		token: 'https://discord.com/api/oauth2/token',
		userinfo: 'https://discord.com/api/users/@me',
		scope: 'identify email',
		clientId: (env) => env.DISCORD_CLIENT_ID,
		clientSecret: (env) => env.DISCORD_CLIENT_SECRET,
		user: (u) => ({
			id: u.id,
			username: u.global_name || u.username,
			avatar: u.avatar ?? null,
			email: u.email,
			email_verified: u.verified
		})
	},
	google: {
		authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
		token: 'https://oauth2.googleapis.com/token',
		userinfo: 'https://openidconnect.googleapis.com/v1/userinfo',
		scope: 'openid email profile',
		clientId: (env) => env.GOOGLE_CLIENT_ID,
		clientSecret: (env) => env.GOOGLE_CLIENT_SECRET,
		user: (u) => ({
			id: u.sub,
			username: u.name || u.email,
			avatar: u.picture ?? null,
			email: u.email,
			email_verified: u.email_verified
		})
	}
};

export function canonicalSub(user) {
	return user.email && user.email_verified
		? String(user.email).trim().toLowerCase()
		: `${user.provider}:${user.id}`;
}

const b64url = (buf) =>
	btoa(String.fromCharCode(...new Uint8Array(buf)))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '');
const b64urlJson = (obj) => b64url(new TextEncoder().encode(JSON.stringify(obj)));

async function hmacKey(secret) {
	return crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign', 'verify']
	);
}

async function signJwt(env, claims) {
	const now = Math.floor(Date.now() / 1000);
	const payload = { ...claims, iat: now, exp: now + Number(env.JWT_TTL_SECONDS || 2592000) };
	const data = `${b64urlJson({ alg: 'HS256', typ: 'JWT' })}.${b64urlJson(payload)}`;
	const sig = await crypto.subtle.sign('HMAC', await hmacKey(env.JWT_SECRET), new TextEncoder().encode(data));
	return `${data}.${b64url(sig)}`;
}

async function verifyJwt(env, token) {
	const [head, body, sig] = (token || '').split('.');
	if (!head || !body || !sig) return null;
	const ok = await crypto.subtle.verify(
		'HMAC',
		await hmacKey(env.JWT_SECRET),
		Uint8Array.from(atob(sig.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)),
		new TextEncoder().encode(`${head}.${body}`)
	);
	if (!ok) return null;
	try {
		const claims = JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/')));
		if (claims.exp && claims.exp < Math.floor(Date.now() / 1000)) return null;
		return claims;
	} catch {
		return null;
	}
}

function allowedOrigins(env) {
	return (env.ALLOWED_ORIGINS || 'https://reold.github.io,https://reold.top,https://svara.reold.top,https://melana.reold.top')
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
}

function cors(env, request) {
	const origin = request.headers.get('Origin');
	const allow = allowedOrigins(env).includes(origin) ? origin : allowedOrigins(env)[0];
	return {
		'Access-Control-Allow-Origin': allow,
		'Access-Control-Allow-Credentials': 'true',
		'Access-Control-Allow-Headers': 'Authorization, Content-Type',
		'Access-Control-Allow-Methods': 'GET, OPTIONS'
	};
}

const json = (env, request, body, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json', ...cors(env, request) }
	});

function parseCookies(request) {
	const out = {};
	for (const part of (request.headers.get('Cookie') || '').split(';')) {
		const [k, ...v] = part.trim().split('=');
		if (k) out[k] = decodeURIComponent(v.join('='));
	}
	return out;
}

async function startAuth(env, request, providerName) {
	const p = PROVIDERS[providerName];
	const url = new URL(request.url);
	const popup = url.searchParams.get('popup') === '1';
	const origin = url.searchParams.get('origin') || '';
	// Never hand a token to an origin that is not allowlisted.
	const targetOrigin = allowedOrigins(env).includes(origin) ? origin : '';
	if (popup && !targetOrigin) return new Response('Origin not allowed', { status: 403 });
	// Redirect fallback target: only allowlisted origins, never open redirect.
	let returnUrl = '';
	try {
		const r = new URL(url.searchParams.get('return') || '');
		if (allowedOrigins(env).includes(r.origin)) returnUrl = r.toString();
	} catch { /* no/invalid return */ }

	const state = b64url(crypto.getRandomValues(new Uint8Array(24)));
	const flow = b64urlJson({ popup, origin: targetOrigin, returnUrl });
	const authorize = new URL(p.authorize);
	authorize.searchParams.set('client_id', p.clientId(env));
	authorize.searchParams.set('redirect_uri', `${url.origin}/${providerName}/callback`);
	authorize.searchParams.set('response_type', 'code');
	authorize.searchParams.set('scope', p.scope);
	authorize.searchParams.set('state', state);
	if (providerName === 'google') authorize.searchParams.set('prompt', 'select_account');

	return new Response(null, {
		status: 302,
		headers: {
			Location: authorize.toString(),
			'Set-Cookie': `reold_auth=${state}.${flow}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`
		}
	});
}

async function callback(env, request, providerName) {
	const p = PROVIDERS[providerName];
	const url = new URL(request.url);
	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const [cookieState, flowRaw] = (parseCookies(request).reold_auth || '').split('.');
	if (!code || !state || state !== cookieState) return new Response('Bad state', { status: 400 });
	let flow = { popup: false, origin: '' };
	try {
		flow = JSON.parse(atob(flowRaw.replace(/-/g, '+').replace(/_/g, '/')));
	} catch { /* redirect fallback */ }

	const tokenRes = await fetch(p.token, {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			client_id: p.clientId(env),
			client_secret: p.clientSecret(env),
			grant_type: 'authorization_code',
			code,
			redirect_uri: `${url.origin}/${providerName}/callback`
		})
	});
	if (!tokenRes.ok) return new Response('Token exchange failed', { status: 502 });
	const { access_token } = await tokenRes.json();

	const userRes = await fetch(p.userinfo, { headers: { Authorization: `Bearer ${access_token}` } });
	if (!userRes.ok) return new Response('Userinfo failed', { status: 502 });
	const raw = { ...p.user(await userRes.json()), provider: providerName };
	const user = { ...raw, id: canonicalSub(raw), pid: raw.id };

	const jwt = await signJwt(env, {
		sub: user.id,
		pid: raw.id,
		username: user.username,
		avatar: user.avatar,
		email: user.email,
		email_verified: user.email_verified,
		provider: providerName
	});
	const clearCookie = 'reold_auth=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0';
	const ttl = Number(env.JWT_TTL_SECONDS || 2592000);
	const domain = url.hostname === 'reold.top' || url.hostname.endsWith('.reold.top')
		? '; Domain=.reold.top' : '';
	const sessionCookie =
		`reold_session=${jwt}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${ttl}${domain}`;
	const cookieHeaders = new Headers();
	cookieHeaders.append('Set-Cookie', clearCookie);
	cookieHeaders.append('Set-Cookie', sessionCookie);

	if (flow.popup && allowedOrigins(env).includes(flow.origin)) {
		const payload = JSON.stringify({ type: `${providerName}-auth`, token: jwt, user }).replace(/</g, '\\u003c');
		return new Response(
			`<!doctype html><script>window.opener&&window.opener.postMessage(${payload},${JSON.stringify(flow.origin)});window.close();</script>`,
			{ headers: (() => { cookieHeaders.set('Content-Type', 'text/html'); return cookieHeaders; })() }
		);
	}
	let back;
	try {
		back = new URL(flow.returnUrl);
		if (!allowedOrigins(env).includes(back.origin)) throw new Error('not allowlisted');
	} catch {
		back = new URL(env.DEFAULT_APP_ORIGIN || 'https://reold.top');
	}
	back.searchParams.set('jwt', jwt);
	back.searchParams.set('auth', providerName);
	cookieHeaders.set('Location', back.toString());
	return new Response(null, { status: 302, headers: cookieHeaders });
}

async function me(env, request, providerName) {
	const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
		|| parseCookies(request).reold_session || '';
	const claims = await verifyJwt(env, token);
	if (!claims || (providerName && claims.provider && claims.provider !== providerName))
		return json(env, request, { error: 'unauthorized' }, 401);
	// Canonicalize pre-email-sub tokens too: verified email wins.
	const sub = claims.email && claims.email_verified
		? String(claims.email).trim().toLowerCase() : claims.sub;
	return json(env, request, {
		id: sub,
		pid: claims.pid || (sub === claims.sub ? claims.sub : undefined),
		username: claims.username,
		avatar: claims.avatar,
		email: claims.email,
		email_verified: claims.email_verified,
		provider: claims.provider || providerName
	});
}

export default {
	async fetch(request, env) {
		const { pathname } = new URL(request.url);
		if (request.method === 'OPTIONS') return new Response(null, { headers: cors(env, request) });
		const [, providerName, action] = pathname.split('/');
		if (providerName === 'me' && !action) return me(env, request, null);
		if (providerName !== 'logout' && !PROVIDERS[providerName])
			return new Response('Not found', { status: 404 });
		if (!action && providerName !== 'logout') return startAuth(env, request, providerName);
		if (action === 'callback') return callback(env, request, providerName);
		if (action === 'me') return me(env, request, providerName);
		if (providerName === 'logout') {
			const url = new URL(request.url);
			const domain = url.hostname.endsWith('.reold.top') || url.hostname === 'reold.top'
				? '; Domain=.reold.top' : '';
			return new Response(null, { status: 204, headers: {
				...cors(env, request),
				'Set-Cookie': `reold_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0${domain}`
			} });
		}
		return new Response('Not found', { status: 404 });
	}
};
