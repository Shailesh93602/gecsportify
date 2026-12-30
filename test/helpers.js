const createApp = require('../app');

const ID = 'a'.repeat(24);
const PHONE = '9123456780';

// A stand-in for the database, holding made-up players.
function fakeStore(players) {
  const rows = players || [
    { _id: ID, fullname: 'Asha Test', phone: PHONE, branch: 'it', semester: '6', batsman: 'none', bowler: 'chinaman', wk: 'none', other: 'none', team: 'Team 1' },
    { _id: 'b'.repeat(24), fullname: '<script>alert(1)</script>', phone: '9123456781', branch: 'ec', semester: '4', batsman: 'right hand batsman', bowler: 'none', wk: 'none', other: 'none', team: 'none' },
  ];
  return {
    rows,
    // Hands over the phone too, so the tests prove the pages do not print it.
    listPublic: async ({ skip = 0, limit = 0, team } = {}) =>
      rows.filter((row) => !team || row.team === team).slice(skip, limit ? skip + limit : undefined),
    count: async () => rows.length,
    teamSizes: async () => Object.fromEntries(rows.map(({ team }) => [team, rows.filter((row) => row.team === team).length])),
    listForAdmin: async () => rows,
    add: async (player) => { rows.push(player); },
    setTeam: async (id, team) => {
      const row = rows.find(({ _id }) => _id === id);
      if (row) row.team = team;
      return Boolean(row);
    },
    remove: async (id) => {
      const index = rows.findIndex(({ _id }) => _id === id);
      if (index >= 0) rows.splice(index, 1);
      return index >= 0;
    },
    erasePhones: async () => rows.forEach((row) => { delete row.phone; }),
  };
}

const LOGIN = { username: 'boss', password: 'correct horse' };

async function start(t, options = {}) {
  const store = options.store || fakeStore();
  const app = createApp({ store, adminUser: LOGIN.username, adminPassword: LOGIN.password, ...options });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const get = (path, headers = {}) => fetch(base + path, { headers, redirect: 'manual' });
  const post = (path, body = {}, headers = {}) =>
    fetch(base + path, { method: 'POST', body: new URLSearchParams(body), headers, redirect: 'manual' });
  const login = async () => (await post('/admin/login', LOGIN)).headers.get('set-cookie').split(';')[0];
  return { base, store, get, post, login };
}

module.exports = { ID, PHONE, LOGIN, fakeStore, start };
