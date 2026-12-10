-- The capitals of Iraq's 18 governorates.
--
-- Cities that already exist are left as they are. The first six below have the
-- same values as in seed.sql, so that a new database does not depend on which
-- of the two runs first.
--
-- The coordinates were compared between GeoNames, Wikidata and, where those
-- two disagreed, OpenStreetMap.
insert into public.cities (slug, name_ar, name_en, country_code, location)
select
  c.slug, c.name_ar, c.name_en, 'IQ',
  extensions.st_setsrid(extensions.st_makepoint(c.lng, c.lat), 4326)::extensions.geography
from (values
  ('nasiriyah',    'الناصرية',   'Nasiriyah',    31.0580, 46.2573),
  ('baghdad',      'بغداد',      'Baghdad',      33.3152, 44.3661),
  ('basra',        'البصرة',     'Basra',        30.5085, 47.7804),
  ('najaf',        'النجف',      'Najaf',        31.9960, 44.3148),
  ('karbala',      'كربلاء',     'Karbala',      32.6160, 44.0249),
  ('erbil',        'أربيل',      'Erbil',        36.1911, 44.0092),
  ('mosul',        'الموصل',     'Mosul',        36.3417, 43.1292),
  ('sulaymaniyah', 'السليمانية', 'Sulaymaniyah', 35.5650, 45.4329),
  ('duhok',        'دهوك',       'Duhok',        36.8661, 42.9879),
  ('kirkuk',       'كركوك',      'Kirkuk',       35.4681, 44.3922),
  ('tikrit',       'تكريت',      'Tikrit',       34.6158, 43.6786),
  ('ramadi',       'الرمادي',    'Ramadi',       33.4206, 43.3078),
  ('baqubah',      'بعقوبة',     'Baqubah',      33.7447, 44.6436),
  ('kut',          'الكوت',      'Kut',          32.5128, 45.8182),
  ('hillah',       'الحلة',      'Hillah',       32.4822, 44.4328),
  ('diwaniyah',    'الديوانية',  'Diwaniyah',    31.9929, 44.9255),
  ('samawah',      'السماوة',    'Samawah',      31.3079, 45.2827),
  ('amarah',       'العمارة',    'Amarah',       31.8356, 47.1448)
) as c (slug, name_ar, name_en, lat, lng)
on conflict (slug) do nothing;
