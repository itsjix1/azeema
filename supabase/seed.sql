-- Seed data (bilingual). Safe to run more than once.

insert into public.categories (slug, name_ar, name_en, sort_order) values
  ('home-cooking', 'طبخ منزلي',    'Home cooking',   1),
  ('sweets-cakes', 'حلويات وكيك',  'Sweets & cakes', 2),
  ('decoration',   'ديكور وتزيين', 'Decoration',     3),
  ('photography',  'تصوير',        'Photography',    4),
  ('hospitality',  'ضيافة',        'Hospitality',    5)
on conflict (slug) do nothing;

insert into public.event_types (slug, name_ar, name_en, sort_order) values
  ('engagement',           'خطوبة',        'Engagement',           1),
  ('birthday',             'عيد ميلاد',    'Birthday',             2),
  ('large-gathering',      'عزيمة كبيرة',  'Large gathering',      3),
  ('graduation',           'تخرج',         'Graduation',           4),
  ('ramadan-iftar',        'إفطار رمضاني', 'Ramadan iftar',        5),
  ('condolence-gathering', 'فاتحة',        'Condolence gathering', 6)
on conflict (slug) do nothing;

-- NOTE: the city coordinates below are approximate city centres and MUST be
-- verified before production use.
-- st_makepoint takes (longitude, latitude), in that order.
insert into public.cities (slug, name_ar, name_en, country_code, location) values
  ('nasiriyah', 'الناصرية', 'Nasiriyah', 'IQ', extensions.st_setsrid(extensions.st_makepoint(46.2573, 31.0580), 4326)::extensions.geography),
  ('baghdad',   'بغداد',    'Baghdad',   'IQ', extensions.st_setsrid(extensions.st_makepoint(44.3661, 33.3152), 4326)::extensions.geography),
  ('basra',     'البصرة',   'Basra',     'IQ', extensions.st_setsrid(extensions.st_makepoint(47.7804, 30.5085), 4326)::extensions.geography),
  ('najaf',     'النجف',    'Najaf',     'IQ', extensions.st_setsrid(extensions.st_makepoint(44.3148, 31.9960), 4326)::extensions.geography),
  ('karbala',   'كربلاء',   'Karbala',   'IQ', extensions.st_setsrid(extensions.st_makepoint(44.0249, 32.6160), 4326)::extensions.geography),
  ('erbil',     'أربيل',    'Erbil',     'IQ', extensions.st_setsrid(extensions.st_makepoint(44.0092, 36.1911), 4326)::extensions.geography)
on conflict (slug) do nothing;
