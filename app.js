const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const createSessions = require('./session');
const { BRANCHES, SEMESTERS, ROLES, TEAMS, roleText, readRegistration } = require('./players');

const PAGE_SIZE = 20;
const LOGIN_TRIES = 8;
const LOGIN_WINDOW = 15 * 60 * 1000;
const HOME_TITLE = 'Sportify Premier League 2023';

module.exports = function createApp({ store, adminUser, adminPassword, registrationOpen = false, secureCookie = true, now = Date.now }) {
  const app = express();
  const sessions = createSessions({ user: adminUser, password: adminPassword, now });
  const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: secureCookie, path: '/admin' };

  app.set('trust proxy', 1);
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  Object.assign(app.locals, { BRANCHES, SEMESTERS, ROLES, TEAMS, roleText, noindex: false });

  app.use(helmet({
    // With the default (no-referrer) browsers send "Origin: null" on our own forms, which the check below refuses.
    referrerPolicy: { policy: 'same-origin' },
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"], styleSrc: ["'self'"], imgSrc: ["'self'"],
        formAction: ["'self'"], baseUri: ["'none'"], frameAncestors: ["'none'"],
      },
    },
  }));
  app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

  // A form on another website must not be able to post here.
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (req.method === 'POST' && origin && origin !== `${req.protocol}://${req.get('host')}`) {
      return res.status(403).render('message', { title: 'Not allowed', text: 'This form was sent from another website.' });
    }
    next();
  });
  app.use(express.urlencoded({ extended: false, limit: '10kb' }));

  // Students' names stay out of search engines.
  const unlisted = (req, res, next) => {
    res.set('X-Robots-Tag', 'noindex');
    res.locals.noindex = true;
    next();
  };
  const notFound = (req, res) =>
    res.status(404).render('message', { title: 'Page not found', text: 'This page does not exist.', noindex: true });

  app.get('/', (req, res) => res.render('home', { title: HOME_TITLE, registrationOpen, errors: [], values: {} }));
  app.get('/about', (req, res) => res.render('about', { title: 'About' }));
  app.get('/contact', (req, res) => res.render('contact', { title: 'Contact' }));

  app.get('/teams', async (req, res) => {
    res.render('teams', { title: 'Teams', sizes: await store.teamSizes() });
  });

  // The first version used /team/team1.
  app.get('/team/:slug', unlisted, async (req, res) => {
    const number = /^(?:team)?(\d{1,2})$/.exec(req.params.slug)?.[1];
    const team = `Team ${Number(number)}`;
    if (!TEAMS.includes(team)) return notFound(req, res);
    res.render('team', { title: team, players: await store.listPublic({ team }) });
  });

  app.get('/players', unlisted, async (req, res) => {
    const total = await store.count();
    const pages = Math.max(Math.ceil(total / PAGE_SIZE), 1);
    const page = Math.min(Math.max(Number.parseInt(req.query.page, 10) || 1, 1), pages);
    const skip = (page - 1) * PAGE_SIZE;
    const players = await store.listPublic({ skip, limit: PAGE_SIZE });
    res.render('players', { title: 'Players', players, total, page, pages, first: skip + 1 });
  });

  app.post('/register', async (req, res) => {
    if (!registrationOpen) {
      return res.status(403).render('message', { title: 'Registration is closed', text: 'The 2023 league is over, so new players cannot sign up.' });
    }
    const { player, errors } = readRegistration(req.body);
    if (errors.length) {
      return res.status(400).render('home', { title: HOME_TITLE, registrationOpen, errors, values: req.body || {} });
    }
    await store.add(player);
    res.redirect(303, '/registered');
  });
  app.get('/registered', (req, res) =>
    res.render('message', { title: 'You are registered', text: 'Your name is on the players list now.', noindex: true }));

  // ---- Admin ----
  const tries = new Map();
  const tooMany = (ip) => {
    const recent = (tries.get(ip) || []).filter((time) => now() - time < LOGIN_WINDOW);
    if (recent.length) tries.set(ip, recent);
    else tries.delete(ip);
    return recent.length >= LOGIN_TRIES;
  };
  const admin = express.Router();
  admin.use(unlisted, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    req.isAdmin = sessions.isValid(req.get('cookie'));
    next();
  });

  admin.get('/', async (req, res) => {
    if (!req.isAdmin) return res.render('login', { title: 'Admin', error: '' });
    res.render('admin', { title: 'Admin', players: await store.listForAdmin(), done: String(req.query.done || '') });
  });
  admin.post('/login', (req, res) => {
    if (tooMany(req.ip)) {
      return res.status(429).render('login', { title: 'Admin', error: 'Too many tries. Wait 15 minutes.' });
    }
    if (!sessions.checkLogin(req.body?.username, req.body?.password)) {
      tries.set(req.ip, [...(tries.get(req.ip) || []), now()]);
      return res.status(401).render('login', { title: 'Admin', error: 'Wrong username or password.' });
    }
    tries.delete(req.ip);
    res.cookie(sessions.COOKIE, sessions.issue(), { ...cookieOptions, maxAge: sessions.maxAge });
    res.redirect(303, '/admin');
  });

  // Everything below needs a signed-in admin.
  admin.use((req, res, next) => {
    if (req.isAdmin) return next();
    res.status(401).render('login', { title: 'Admin', error: 'Please sign in first.' });
  });
  admin.param('id', (req, res, next, id) => (/^[0-9a-f]{24}$/.test(id) ? next() : notFound(req, res)));

  admin.post('/logout', (req, res) => {
    res.clearCookie(sessions.COOKIE, cookieOptions);
    res.redirect(303, '/');
  });
  admin.post('/players/:id/team', async (req, res) => {
    const team = req.body?.team;
    if (team !== 'none' && !TEAMS.includes(team)) {
      return res.status(400).render('message', { title: 'Unknown team', text: 'Pick a team from the list.' });
    }
    if (!(await store.setTeam(req.params.id, team))) return notFound(req, res);
    res.redirect(303, '/admin?done=team');
  });
  admin.post('/players/:id/remove', async (req, res) => {
    if (!(await store.remove(req.params.id))) return notFound(req, res);
    res.redirect(303, '/admin?done=removed');
  });
  admin.post('/phones/erase', async (req, res) => {
    if (req.body?.confirm !== 'ERASE') {
      return res.status(400).render('message', { title: 'Nothing was erased', text: 'Type ERASE in the box to confirm.' });
    }
    await store.erasePhones();
    res.redirect(303, '/admin?done=phones');
  });
  app.use('/admin', admin);

  app.get(['/aplayers', '/addteam'], (req, res) => res.redirect(301, '/admin'));
  app.use(notFound);
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.status >= 400 && error.status < 500) {
      return res.status(error.status).render('message', { title: 'That request did not work', text: 'Go back and try again.' });
    }
    console.error(error);
    res.status(503).render('message', { title: 'The players list is not available', text: 'Please try again in a few minutes.', noindex: true });
  });
  return app;
};
