const createApp = require('./app');
const store = require('./store');

const app = createApp({
  store,
  adminUser: process.env.ADMIN_USER,
  adminPassword: process.env.ADMIN_PASSWORD,
  registrationOpen: process.env.REGISTRATION_OPEN === 'true',
  secureCookie: process.env.NODE_ENV === 'production',
});

if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`http://localhost:${port}`));
}

module.exports = app;
