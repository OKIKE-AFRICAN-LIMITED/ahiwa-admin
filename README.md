# Ahiwa admin

The private admin app for [Ahiwa](https://ahiwa-murex.vercel.app), kept apart from the public shop site.

- **Who can use it:** only accounts whose role is `admin` in the market database. Admins must turn on two-step
  sign-in (an authenticator app) the first time, and enter a code every time after.
- **The real lock is the database:** every read and change goes through Supabase row level security and checks in the
  database functions. An admin who has set up two-step sign-in counts as an admin only in a session that passed its
  code (`private.is_admin()` in the public repo's `supabase/migrations`). This app holds no secrets.
- **What it does:** approve sections, street names and businesses' billboard designs; look after shops, stalls,
  streets and billboards; see accounts and the waitlist; read the activity log of every admin change.
- **Safety extras:** signs out after 30 minutes without use, is kept out of search engines, can't be shown inside
  another site, and loads scripts only from itself (see `vercel.json`).

## Running it

```sh
npm install
npm run dev
```

## Settings (Vercel → Project → Settings → Environment Variables)

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | the market database address, `https://bslsgrmzfrngivbnjptd.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | the same publishable key the public site uses (never the secret `service_role` key) |
| `VITE_SITE_URL` | the public shop site, `https://ahiwa-murex.vercel.app` |

Without them the app falls back to the same values, so it also works as is.

## Files

```
src/
  App.jsx        sign-in, two-step set-up and code, idle sign-out
  AdminPage.jsx  the dashboard and its tabs
  admin.js       every read and change the dashboard makes
  supabase.js    the database client and settings
  data.js        billboard spot names, shop colours
  image.js       crops billboard pictures
  util.js        prices, phone numbers, plain error messages
```
