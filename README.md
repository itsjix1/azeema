# Azeema (عزيمة)

A bilingual (Arabic / English) marketplace for event and gathering services.

## Development

```powershell
npm install
Copy-Item .env.example .env.local   # then fill in the values
npm run dev
```

Open http://localhost:3000. The default locale is Arabic (`/ar`); English is at `/en`.

## Structure

- `src/app/[locale]/`: pages
- `src/i18n/`: routing, navigation and formatting
- `messages/`: translations
- `supabase/`: database migrations and seed data
