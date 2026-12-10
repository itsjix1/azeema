# Azeema (عزيمة)

A bilingual (Arabic / English) marketplace for event and gathering services.

## Development

```powershell
npm install
Copy-Item .env.example .env.local   # then fill in the values
npm run dev
```

Open http://localhost:3000. The default locale is Arabic (`/ar`); English is at `/en`.

## Running tests

```powershell
npm run test:db    # database tests
npm test           # browser tests
npm run test:all   # both
```

- **Database tests** (`supabase/tests/`) apply every migration in order, then the seed, to an
  in-memory Postgres with PostGIS. They need no Docker and never touch the live project. Supabase
  Storage is only imitated, so its size and type limits are not tested.
- **Browser tests** (`tests/`) need Google Chrome. Stop `npm run dev` first: they start the app
  themselves.

## Structure

- `src/app/[locale]/`: pages
- `src/i18n/`: routing, navigation and formatting
- `messages/`: translations
- `supabase/`: database migrations, seed data, email templates and database tests
- `tests/`: browser tests
- `public/`: icons and the sharing image, made by `scripts/brand-assets.mjs`
