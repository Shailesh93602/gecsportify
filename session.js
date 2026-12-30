// Admin sign-in without a session store: a signed cookie, because each request may reach a new server.
const crypto = require('node:crypto');

const HOURS_2 = 2 * 60 * 60 * 1000;
const COOKIE = 'gec_admin';

const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();
const same = (a, b) => crypto.timingSafeEqual(digest(a), digest(b));

module.exports = function createSessions({ user, password, now = Date.now }) {
  const enabled = Boolean(user && password);
  // Changing the password changes the key, which signs everyone out.
  const key = enabled ? crypto.scryptSync(password, `gecsportify:${user}`, 32) : null;
  const sign = (text) => crypto.createHmac('sha256', key).update(text).digest('base64url');

  return {
    COOKIE,
    maxAge: HOURS_2,
    checkLogin(givenUser, givenPassword) {
      const userOk = same(givenUser, user);
      const passwordOk = same(givenPassword, password);
      return enabled && userOk && passwordOk;
    },
    issue() {
      const expires = String(now() + HOURS_2);
      return `${expires}.${sign(expires)}`;
    },
    isValid(cookieHeader) {
      if (!enabled) return false;
      const pair = String(cookieHeader || '').split(/;\s*/).find((part) => part.startsWith(`${COOKIE}=`));
      const [expires, signature] = pair ? pair.slice(COOKIE.length + 1).split('.') : [];
      return Boolean(expires && signature) && same(signature, sign(expires)) && Number(expires) > now();
    },
  };
};
