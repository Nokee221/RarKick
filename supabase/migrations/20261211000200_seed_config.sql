-- Default game configuration and categories (docs/ARCHITECTURE.md § 3).
-- Mirrors src/domain/config.ts DEFAULT_CONFIG.

insert into public.app_config (key, value) values
  ('tier_thresholds',     '{"common": 0.08, "medium": 0.02, "rare": 0.005}'),
  ('tier_deltas',         '{"4": 3, "3": 2, "2": 1, "1": -1, "0": -2}'),
  ('goal_distance',       '3'),
  ('questions_per_match', '8'),
  ('answer_seconds',      '25'),
  ('answer_grace_seconds','2'),
  ('question_repeat_days','60'),
  ('stats_min_answers',   '200'),
  ('answer_max_length',   '60'),
  ('timezone',            '"Europe/Sarajevo"')
on conflict (key) do nothing;

insert into public.categories (slug, name) values
  ('geografija',        'Geografija'),
  ('historija',         'Historija'),
  ('nauka-tehnologija', 'Nauka i tehnologija'),
  ('filmovi-serije',    'Filmovi i serije'),
  ('muzika',            'Muzika'),
  ('hrana-pice',        'Hrana i piće'),
  ('priroda-zivotinje', 'Priroda i životinje'),
  ('sport',             'Sport'),
  ('opca-kultura',      'Opća kultura'),
  ('poznate-licnosti',  'Poznate ličnosti')
on conflict (slug) do nothing;
