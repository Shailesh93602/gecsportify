const test = require('node:test');
const assert = require('node:assert/strict');
const createSessions = require('../session');
const { ID, PHONE, LOGIN, start } = require('./helpers');

test('without signing in, nothing private shows and nothing changes', async (t) => {
  const { get, post, store } = await start(t);
  const before = structuredClone(store.rows);
  const html = await (await get('/admin')).text();
  assert.match(html, /Admin sign in/);
  assert.ok(!html.includes(PHONE) && !html.includes('Asha Test'));
  for (const [path, body] of [[`/admin/players/${ID}/team`, { team: 'Team 2' }], [`/admin/players/${ID}/remove`, {}], ['/admin/phones/erase', { confirm: 'ERASE' }]]) {
    assert.equal((await post(path, body)).status, 401, path);
    assert.equal((await post(path, body, { cookie: 'gec_admin=9999999999999.forged' })).status, 401, path);
  }
  assert.deepEqual(store.rows, before);
});

test('the right login opens the admin page with a safe cookie', async (t) => {
  const { get, post } = await start(t);
  const response = await post('/admin/login', LOGIN);
  assert.equal(response.status, 303);
  const cookie = response.headers.get('set-cookie');
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/admin', 'Max-Age=7200']) assert.ok(cookie.includes(flag), flag);
  const page = await get('/admin', { cookie: cookie.split(';')[0] });
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.match(await page.text(), new RegExp(PHONE));
});

test('a wrong login is refused, and the admin page is closed when no login is set', async (t) => {
  const { post } = await start(t);
  for (const body of [{}, { ...LOGIN, password: 'no' }, { ...LOGIN, username: 'no' }]) assert.equal((await post('/admin/login', body)).status, 401);

  const closed = await start(t, { adminUser: undefined, adminPassword: undefined });
  for (const body of [{}, { username: '', password: '' }, { username: 'undefined', password: 'undefined' }]) {
    assert.equal((await closed.post('/admin/login', body)).status, 401);
  }
});

test('eight wrong tries block the login for 15 minutes', async (t) => {
  let clock = 1_000_000;
  const { post } = await start(t, { now: () => clock });
  for (let index = 0; index < 8; index++) assert.equal((await post('/admin/login', { username: 'x', password: 'x' })).status, 401);
  assert.equal((await post('/admin/login', LOGIN)).status, 429);
  clock += 15 * 60 * 1000;
  assert.equal((await post('/admin/login', LOGIN)).status, 303);
});

test('an admin can set a team, remove a player and erase phone numbers', async (t) => {
  const { get, post, login, store } = await start(t);
  const cookie = await login();
  const send = (path, body) => post(path, body, { cookie });

  assert.equal((await send(`/admin/players/${ID}/team`, { team: 'Team 7' })).status, 303);
  assert.equal(store.rows[0].team, 'Team 7');
  assert.equal((await send(`/admin/players/${ID}/team`, { team: 'Team 11' })).status, 400);
  assert.equal(store.rows[0].team, 'Team 7');
  assert.equal((await send(`/admin/players/${'c'.repeat(24)}/remove`)).status, 404);
  assert.equal((await send('/admin/players/not-an-id/remove')).status, 404);

  assert.equal((await send('/admin/phones/erase', { confirm: 'yes' })).status, 400);
  assert.equal(store.rows[0].phone, PHONE);
  assert.equal((await send('/admin/phones/erase', { confirm: 'ERASE' })).status, 303);
  assert.ok(store.rows.every((row) => !('phone' in row)));

  assert.equal((await send(`/admin/players/${ID}/remove`)).status, 303);
  assert.equal(store.rows.length, 1);
  assert.match(await (await get('/admin?done=removed', { cookie })).text(), /Player removed/);
});

test('signing out clears the cookie', async (t) => {
  const { post, login } = await start(t);
  const response = await post('/admin/logout', {}, { cookie: await login() });
  assert.match(response.headers.get('set-cookie'), /gec_admin=;.*Expires=Thu, 01 Jan 1970/);
});

test('a session ends after two hours and cannot be changed or reused with a new password', () => {
  let clock = 1000;
  const now = () => clock;
  const sessions = createSessions({ user: 'boss', password: 'one', now });
  const value = sessions.issue();
  const [expires, signature] = value.split('.');
  assert.ok(sessions.isValid(`other=1; gec_admin=${value}`));
  assert.ok(!sessions.isValid(`gec_admin=${Number(expires) + 1}.${signature}`));
  assert.ok(!createSessions({ user: 'boss', password: 'two', now }).isValid(`gec_admin=${value}`));
  for (const bad of [undefined, '', 'gec_admin=', `gec_admin=${expires}`]) assert.ok(!sessions.isValid(bad));
  clock += 2 * 60 * 60 * 1000;
  assert.ok(!sessions.isValid(`gec_admin=${value}`));
});
