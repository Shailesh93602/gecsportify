# GEC Sportify

The website of the student cricket club at Government Engineering College, Bhavnagar. It was made in 2023 for the Sportify Premier League: students registered as players, and the organisers put them into ten teams.

Live: https://gecsportify.vercel.app

## What it does

- Lists the teams and players. Phone numbers are never read from the database for a public page.
- Takes player registrations when `REGISTRATION_OPEN=true`. It is closed now, because the 2023 league is over.
- Has an admin page at `/admin`, where the organisers set teams, remove players and erase phone numbers. It stays closed until `ADMIN_USER` and `ADMIN_PASSWORD` are set.

## Run it

Needs Node 24 and a MongoDB database.

```sh
npm install
cp .env.example .env   # then fill it in
npm run dev            # http://localhost:3000
npm test               # needs no database
```

## Files

| File | What it holds |
| --- | --- |
| `app.js` | Pages, admin routes, security headers |
| `store.js` | All database reads and writes |
| `session.js` | Admin sign-in cookie |
| `players.js` | Branches, roles, teams and the registration checks |
| `views/`, `public/` | Pages (EJS), styles and images |

Built with Express, EJS and Mongoose. Hosted on Vercel, which deploys `main`.
