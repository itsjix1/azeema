# Email templates

Paste these into the Supabase dashboard, under Authentication > Emails > Templates.

| Template in the dashboard | File | Subject |
| --- | --- | --- |
| Confirm sign up | `confirmation.html` | `أكّد بريدك الإلكتروني في عزيمة \| Confirm your email for Azeema` |
| Magic link | `magic-link.html` | `رابط تسجيل الدخول إلى عزيمة \| Your Azeema login link` |
| Reset password | `recovery.html` | `كلمة مرور جديدة في عزيمة \| Reset your Azeema password` |
| Change email address | `email-change.html` | `أكّد تغيير بريدك في عزيمة \| Confirm your new email for Azeema` |

In the subjects, `\|` is a plain `|`.

Under Authentication > URL Configuration:

- **Site URL**: the address of the site, without a slash at the end.
- **Redirect URLs**: the same address followed by `/**`. Without it, links lose the language and
  the page to return to.
