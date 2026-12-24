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
		assert.equal(user.id, '123');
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
