import { test } from 'node:test';
import assert from 'node:assert';
import worker from '../src/index.js';

const env = {
	DISCORD_CLIENT_ID: 'd-id', DISCORD_CLIENT_SECRET: 'd-secret',
	GOOGLE_CLIENT_ID: 'g-id', GOOGLE_CLIENT_SECRET: 'g-secret',
	JWT_SECRET: 'test-secret', ALLOWED_ORIGINS: 'https://reold.top',
	DEFAULT_APP_ORIGIN: 'https://reold.top'
};

test('google start redirects to Google with callback + state cookie', async () => {
	const res = await worker.fetch(new Request('https://auth.reold.workers.dev/google?popup=1&origin=https://reold.top'), env);
	assert.equal(res.status, 302);
	const loc = new URL(res.headers.get('location'));
	assert.equal(loc.origin + loc.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
	assert.equal(loc.searchParams.get('redirect_uri'), 'https://auth.reold.workers.dev/google/callback');
	assert.match(res.headers.get('set-cookie'), /reold_auth=/);
});

test('popup to non-allowlisted origin is refused', async () => {
	const res = await worker.fetch(new Request('https://auth.reold.workers.dev/google?popup=1&origin=https://evil.example'), env);
	assert.equal(res.status, 403);
});

test('google callback mints Reold JWT, /google/me verifies it', async () => {
	const start = await worker.fetch(new Request('https://auth.reold.workers.dev/google?popup=1&origin=https://reold.top'), env);
	const cookie = start.headers.get('set-cookie').split(';')[0];
	const state = new URL(start.headers.get('location')).searchParams.get('state');
	const realFetch = globalThis.fetch;
	globalThis.fetch = async (url) => {
		if (String(url).includes('oauth2.googleapis.com'))
			return Response.json({ access_token: 'at' });
		return Response.json({ sub: '123', name: 'Aadhi', picture: 'https://x/p.png', email: 'a@b.c', email_verified: true });
	};
	try {
		const cb = await worker.fetch(
			new Request(`https://auth.reold.workers.dev/google/callback?code=abc&state=${state}`, { headers: { Cookie: cookie } }),
			env
		);
		const html = await cb.text();
		const token = html.match(/"token":"([^"]+)"/)[1];
		assert.match(html, /"type":"google-auth"/);
		const me = await worker.fetch(
			new Request('https://auth.reold.workers.dev/google/me', { headers: { Authorization: `Bearer ${token}` } }),
			env
		);
		assert.equal(me.status, 200);
		const user = await me.json();
		assert.equal(user.id, 'a@b.c'); assert.equal(user.pid, '123');
		assert.equal(user.provider, 'google');
		// same JWT must not pass as discord
		const wrong = await worker.fetch(
			new Request('https://auth.reold.workers.dev/discord/me', { headers: { Authorization: `Bearer ${token}` } }),
			env
		);
		assert.equal(wrong.status, 401);
	} finally {
		globalThis.fetch = realFetch;
	}
});

test('callback sets .reold.top session cookie, /me accepts cookie, evil return refused', async () => {
	const start = await worker.fetch(new Request('https://auth.reold.top/google?return=https://evil.example/x'), env);
	const cookie = start.headers.get('set-cookie').split(';')[0];
	const state = new URL(start.headers.get('location')).searchParams.get('state');
	assert.equal(new URL(start.headers.get('location')).searchParams.get('redirect_uri'),
		'https://auth.reold.top/google/callback');
	const realFetch = globalThis.fetch;
	globalThis.fetch = async (url) => String(url).includes('oauth2.googleapis.com')
		? Response.json({ access_token: 'at' })
		: Response.json({ sub: '9', name: 'A', email: 'a@b.c', email_verified: true });
	try {
		const cb = await worker.fetch(
			new Request(`https://auth.reold.top/google/callback?code=abc&state=${state}`, { headers: { Cookie: cookie } }), env);
		assert.equal(cb.status, 302);
		assert.match(new URL(cb.headers.get('location')).origin, /reold\.top/);
		assert.doesNotMatch(cb.headers.get('location'), /evil/);
		const setCookies = cb.headers.getSetCookie ? cb.headers.getSetCookie() : [cb.headers.get('set-cookie')];
		const session = setCookies.find((c) => c.startsWith('reold_session='));
		assert.match(session, /Domain=\.reold\.top/);
		assert.match(session, /HttpOnly/);
		const me = await worker.fetch(new Request('https://auth.reold.top/me',
			{ headers: { Cookie: session.split(';')[0] } }), env);
		assert.equal(me.status, 200);
		assert.equal((await me.json()).provider, 'google');
		const anon = await worker.fetch(new Request('https://auth.reold.top/me'), env);
		assert.equal(anon.status, 401);
	} finally { globalThis.fetch = realFetch; }
});

test('canonicalSub: verified email merges providers, unverified never does', async () => {
	const { canonicalSub } = await import('../src/index.js');
	assert.equal(canonicalSub({ provider: 'google', id: '1', email: 'A@B.c', email_verified: true }), 'a@b.c');
	assert.equal(canonicalSub({ provider: 'discord', id: '2', email: 'a@b.c', email_verified: true }), 'a@b.c');
	assert.equal(canonicalSub({ provider: 'discord', id: '2', email: 'a@b.c', email_verified: false }), 'discord:2');
	assert.equal(canonicalSub({ provider: 'google', id: '1' }), 'google:1');
});
