const test = require('node:test');
const assert = require('node:assert/strict');
const { PHONE, fakeStore, start } = require('./helpers');

const VALID = { fullname: 'Ravi Test', phone: '9876501234', branch: 'cse', semester: '4', batsman: 'left hand batsman' };

test('no public page prints a phone number', async (t) => {
  const { get } = await start(t);
  for (const path of ['/', '/teams', '/players', '/team/1', '/about', '/contact']) {
    const response = await get(path);
    const html = await response.text();
    assert.equal(response.status, 200, path);
    assert.ok(!html.includes(PHONE), path);
  }
});

test('the database is never asked for phone numbers on public pages', () => {
  const source = require('node:fs').readFileSync(require.resolve('../store'), 'utf8');
  const fields = /PUBLIC_FIELDS = '([^']+)'/.exec(source)[1].split(' ');
  assert.ok(fields.includes('fullname'));
  assert.ok(!fields.includes('phone'));
});

test('players page shows names, renamed styles and escapes HTML', async (t) => {
  const { get } = await start(t);
  const html = await (await get('/players')).text();
  assert.match(html, /Asha Test/);
  assert.match(html, /left arm wrist spin/);
  assert.match(html, /No team yet/);
  assert.ok(!html.includes('<script>alert(1)'));
  assert.match(html, /&lt;script&gt;/);
});

test('players are split into pages of 20', async (t) => {
  const people = Array.from({ length: 45 }, (_, index) => ({ fullname: `Player number ${index + 1}.`, branch: 'it', semester: '2', wk: 'wicket keeper batsman', team: 'Team 2' }));
  const { get } = await start(t, { store: fakeStore(people) });
  const page = async (query) => (await get(`/players${query}`)).text();
  const second = await page('?page=2');
  assert.match(second, /Player number 21\./);
  assert.match(second, /Player number 40\./);
  assert.ok(!second.includes('Player number 41.') && !second.includes('Player number 20.'));
  assert.match(second, /Page 2 of 3/);
  assert.match(await page('?page=99'), /Page 3 of 3/);
  assert.match(await page('?page=-4'), /Page 1 of 3/);
  assert.match(await page('?page=abc'), /Page 1 of 3/);
});

test('teams page shows sizes, old and new team links work', async (t) => {
  const { get } = await start(t);
  assert.match(await (await get('/teams')).text(), /Team 1<\/strong><span>1 player</);
  for (const path of ['/team/1', '/team/team1']) assert.match(await (await get(path)).text(), /Asha Test/);
  assert.match(await (await get('/team/2')).text(), /no players yet/);
  for (const path of ['/team/0', '/team/11', '/team/admin']) assert.equal((await get(path)).status, 404, path);
});

test('unknown pages say 404, old admin links move', async (t) => {
  const { get } = await start(t);
  const missing = await get('/nothing');
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /Page not found/);
  for (const path of ['/aplayers', '/addteam']) {
    const moved = await get(path);
    assert.equal(moved.status, 301);
    assert.equal(moved.headers.get('location'), '/admin');
  }
});

test('names stay out of search engines, other pages do not', async (t) => {
  const { get } = await start(t);
  for (const path of ['/players', '/team/1', '/admin']) assert.equal((await get(path)).headers.get('x-robots-tag'), 'noindex', path);
  assert.equal((await get('/')).headers.get('x-robots-tag'), null);
});

test('security headers are set and pages carry no scripts', async (t) => {
  const { get } = await start(t);
  const response = await get('/');
  assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(response.headers.get('referrer-policy'), 'same-origin');
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.doesNotMatch(await response.text(), /<script|<style| style=| on[a-z]+=/);
});

test('every local file a page points to exists', async (t) => {
  const { get } = await start(t);
  const files = new Set(['/robots.txt', '/sitemap.xml', '/images/hero.jpg']);
  for (const path of ['/', '/teams']) {
    for (const [, file] of (await (await get(path)).text()).matchAll(/(?:src|href)="(\/[^"]+\.\w+)"/g)) files.add(file);
  }
  assert.ok(files.size >= 6);
  for (const file of files) assert.equal((await get(file)).status, 200, file);
});

test('registration is closed unless it is switched on', async (t) => {
  const { get, post, store } = await start(t);
  assert.ok(!(await (await get('/')).text()).includes('action="/register"'));
  assert.equal((await post('/register', VALID)).status, 403);
  assert.equal(store.rows.length, 2);
});

test('an open registration saves the player without a team', async (t) => {
  const { get, post, store } = await start(t, { registrationOpen: true });
  assert.match(await (await get('/')).text(), /action="\/register"/);
  const response = await post('/register', { ...VALID, fullname: '  Ravi   Test ', team: 'Team 1', isAdmin: 'yes' });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/registered');
  assert.deepEqual(store.rows.at(-1), { ...VALID, bowler: 'none', wk: 'none', other: 'none', team: 'none' });
});

test('a wrong registration is refused and keeps what was typed', async (t) => {
  const { post, store } = await start(t, { registrationOpen: true });
  const wrong = [
    [{ fullname: 'R' }, /full name/], [{ fullname: 'x'.repeat(61) }, /full name/],
    [{ phone: '12345' }, /10-digit/], [{ phone: '5876501234' }, /10-digit/],
    [{ branch: 'constructor' }, /branch/], [{ semester: '3' }, /semester/],
    [{ batsman: 'both hands' }, /batting/], [{ batsman: '' }, /at least one/],
  ];
  for (const [change, message] of wrong) {
    const response = await post('/register', { ...VALID, ...change });
    const html = await response.text();
    assert.equal(response.status, 400, JSON.stringify(change));
    assert.match(html, message);
  }
  assert.match(await (await post('/register', { ...VALID, phone: '1' })).text(), /value="Ravi Test"/);
  assert.equal(store.rows.length, 2);
});

test('a form from another website is refused', async (t) => {
  const { base, post, store } = await start(t, { registrationOpen: true });
  for (const origin of ['https://evil.example', 'null']) assert.equal((await post('/register', VALID, { origin })).status, 403);
  assert.equal(store.rows.length, 2);
  assert.equal((await post('/register', VALID, { origin: base })).status, 303);
});

test('a database failure gives a clear page and hides the reason', async (t) => {
  t.mock.method(console, 'error', () => {});
  const store = { ...fakeStore(), count: async () => { throw new Error('secret host'); } };
  const { get, post } = await start(t, { store, registrationOpen: true });
  const response = await get('/players');
  const html = await response.text();
  assert.equal(response.status, 503);
  assert.match(html, /not available/);
  assert.ok(!html.includes('secret host'));
  assert.equal((await post('/register', { fullname: 'x'.repeat(20000) })).status, 413);
});
