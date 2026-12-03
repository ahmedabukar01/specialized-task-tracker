# Focus Tracker (Express + Prisma + PostgreSQL)

Focus timer with tasks, categories, a daily target, date-range reports, and logins.
Only admins can create accounts.

## Run it

```bash
docker compose up -d            # PostgreSQL 16 on port 5432
cp .env.example .env            # then edit .env (see below)
npm install
npx prisma migrate dev --name init
npm run seed                    # creates the first admin from .env
npm run dev                     # open http://localhost:3000
```

In `.env`, set `JWT_SECRET` to a long random string (`openssl rand -hex 32`) and choose
`ADMIN_USERNAME` / `ADMIN_PASSWORD` for your first admin. Log in, open the **Users** tab,
and add everyone else.

For production: `npm run db:deploy && npm start`, serve it over HTTPS, and set `COOKIE_SECURE=true`.

## How the project is organised

```
prisma/schema.prisma        the database tables (edit, then run a migration)
prisma/seed.js              creates the first admin
src/server.js               starts Express and connects the routes
src/config.js               reads .env
src/users.js                user helpers: default categories, username rules
src/middleware/auth.js      requireLogin / requireAdmin
src/middleware/loginLimit.js  blocks password guessing
src/routes/*.js             one file per part of the API
public/index.html           page layout (login, tabs)
public/style.css            colors and layout
public/app.js               browser code, in numbered sections
```

## Where to change things

| I want to... | Edit |
|---|---|
| Change the starter categories for new users | `DEFAULT_CATEGORIES` in `src/users.js` |
| Change username / password rules | `src/users.js` (username), `src/routes/users.js` and `auth.js` (password) |
| Change timer lengths (15/25/50/90) | the `[15, 25, 50, 90]` list in `renderFocus()` in `public/app.js` |
| Change the default daily target | `dailyTargetMin @default(360)` in `schema.prisma` |
| Change colors | the variables at the top of `public/style.css` |
| Add a new field (e.g. task notes) | `schema.prisma` → `npx prisma migrate dev` → the route → `app.js` |
| Change login lockout (10 tries / 15 min) | top of `src/middleware/loginLimit.js` |

## How the data fits together

- Every user has their own categories, tasks and sessions. Every query filters by `userId`.
- Deleting a **category** deletes its tasks. Logged **sessions are kept**, because each session
  stores its own copy of the task title and category name/color. Reports stay correct.
- Deleting a **user** deletes all of their data.

## API

| Method | Path | Notes |
|---|---|---|
| POST | /api/auth/login | `{username, password}` sets a login cookie |
| POST | /api/auth/logout | |
| GET | /api/auth/me | current user |
| POST | /api/auth/password | `{currentPassword, newPassword}` |
| GET, POST | /api/users | admin only. POST: `{username, password, role}` |
| PATCH | /api/users/:id/password | admin only. `{password}` |
| DELETE | /api/users/:id | admin only. You can't delete yourself |
| GET, POST | /api/categories | `{name, color?}` |
| PATCH, DELETE | /api/categories/:id | |
| GET, POST | /api/tasks | `{title, categoryId}` |
| PATCH, DELETE | /api/tasks/:id | `{title?, categoryId?, done?}` |
| POST | /api/sessions | `{taskId, seconds, startedAt}` |
| DELETE | /api/sessions/:id | |
| GET | /api/reports?from=YYYY-MM-DD&to=YYYY-MM-DD&offset=-180 | the date-range report |
| PUT | /api/settings | `{dailyTargetMin}` |

## Security notes

- Passwords are stored as bcrypt hashes. The login cookie is `httpOnly` and `sameSite=lax`.
- 10 wrong passwords from one IP block that IP for 15 minutes (in memory, resets on restart).
- There is no password-reset email. An admin resets passwords in the Users tab.

## Upgrading from the first version

The database tables changed (users were added). If you already ran the first version, wipe the
dev database once: `npx prisma migrate reset`. This deletes all data.
