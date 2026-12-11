# Azeema (عزيمة)

A bilingual (Arabic / English) marketplace for event and gathering services in Iraq: home cooking,
sweets, decoration, photography and hospitality. Customers find providers near them and contact
them directly by phone or WhatsApp. There are no payments and no middleman.

Built by Jix.

**Live demo:** https://azeema-azure.vercel.app

## Features

- **Two languages throughout**: Arabic, right to left, is the default; English mirrors it.
- **Search by place**: pick a city, or use "near me". Filter by category, budget, rating and
  verification; sort by distance, price or rating.
- **Public listings**: photos, packages, prices, reviews and an approximate map, with structured
  data for search engines.
- **Onboarding wizard and dashboard**: providers publish, edit, pause and delete their own listing.
- **Photos**: shrunk and cleaned of metadata in the browser, then uploaded with progress.
- **Reviews**: ratings, replies from providers, and reports.
- **Admin panel**: verification, suspensions, bans, reports, categories, cities, exchange rates and
  an audit log.
- **Accounts**: email or Google, and self-service account deletion.

## Screenshots

| Home | Search | Listing |
| --- | --- | --- |
| ![Home page in English](docs/screenshots/home.png) | ![Search results in Baghdad](docs/screenshots/search.png) | ![A public listing](docs/screenshots/listing.png) |

| Arabic home (desktop) | Arabic home (phone) |
| --- | --- |
| ![Home page in Arabic](docs/screenshots/home-ar.png) | <img src="docs/screenshots/home-ar-mobile.png" alt="Home page in Arabic on a phone" width="240"> |

## Stack

| Part | Choice |
| --- | --- |
| App | Next.js 16 (App Router, Cache Components), React 19, TypeScript |
| Styling | Tailwind CSS 4 |
| Languages | next-intl |
| Database, login, files | Supabase: Postgres, Auth and Storage |
| Location search | PostGIS |
| Maps | MapLibre GL with OpenFreeMap |
| Validation | Zod |
| Tests | Node's test runner, PGlite (Postgres in memory), Puppeteer with Chrome |
| Hosting | Vercel |

## Key architecture decisions

### Location privacy

Many providers work from home, so the exact point they place on the map never becomes public.

- The database also stores the point snapped to a 0.01° grid (about 1 km). Only that one is
  readable, enforced by column privileges: even the owner reads the exact one through a function.
- Searches use only the snapped point. Filtering or sorting by the exact one would leak it, because
  anyone could narrow the radius until a listing disappears and so measure the distance.
- The public map shows a circle, never a pin, and is only loaded when asked for.
- Visitors who search near them have their own coordinates rounded in the browser.

### Row level security first

The app has no secret database key. Every query runs with the rights of the visitor, and the
database itself decides what they may read or change, so calling the API directly gains nothing.

- Row level security policies and column grants cover every table; triggers guard what policies
  cannot express, such as who may change which column of a review.
- Phone numbers are in a table that the public cannot read. A function reveals one at a time, at
  most 30 per hour and IP address, of which only a salted hash is stored.
- Reviews and reports are rate limited, and admin actions are logged, by triggers.
- Deleting a listing or an account removes its photos first, and the database refuses to go on if
  any are left.
- A Content-Security-Policy limits pages to the site itself, Supabase and the map tiles.

### EXIF stripping

Photos from phones contain the place where they were taken. The browser draws each photo to a canvas
and encodes it again from the pixels alone, so the metadata never leaves the device.

### PostGIS search

`search_vendors()` finds listings around a city or a point with spatial indexes, respects how far
each provider travels, and compares prices across currencies. It runs with the rights of the
visitor, so the policies above apply to searches too.

## Running it locally

You need Node.js 22.18 or later and a [Supabase](https://supabase.com) project.

```powershell
npm install
Copy-Item .env.example .env.local   # then fill in the values
npx supabase link                   # choose your own project
npx supabase db push                # applies supabase/migrations
npm run dev
```

Open http://localhost:3000. Arabic is at `/ar` and English at `/en`. Run `supabase/seed.sql` in the
SQL editor for the initial data. The emails and redirect addresses are set up as described in
[supabase/templates](supabase/templates/README.md).

| Variable | What it is |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | The address of the Supabase project |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Its publishable key |
| `SITE_URL` | Where the site is published |
| `CRON_SECRET` | A long random text. Only on Vercel, for the daily job |

Once a day, Vercel calls `/api/cron/keep-alive` (see `vercel.json`), which keeps the Supabase project
from being paused and deletes old rate limit records.

## Running tests

```powershell
npm run test:db    # database tests
npm test           # browser tests
npm run test:all   # both
npm run lint
```

- **Database tests** (`supabase/tests/`) apply every migration in order, then the seed, to an
  in-memory Postgres with PostGIS. They need no Docker and never touch the live project. Supabase
  Storage is only imitated, so its size and type limits are not tested.
- **Browser tests** (`tests/`) need Google Chrome. Stop `npm run dev` first: they start the app
  themselves. They fail if a page breaks the Content-Security-Policy.

## Structure

- `src/app/[locale]/`: pages
- `src/i18n/`: routing, navigation and formatting
- `messages/`: translations
- `supabase/`: database migrations, seed data, email templates and database tests
- `tests/`: browser tests
- `public/`: icons and the sharing image, made by `scripts/brand-assets.mjs`

## License

MIT, see [LICENSE](LICENSE).
