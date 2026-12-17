-- 001_reference.sql — the reference half of the seed (PLAN.md §3.4): everything
-- a fresh database needs before any account exists. No accounts, no passwords,
-- so this half is pure SQL; the demo half is Youssef's db/seed/demo.mjs, which
-- hashes DEMO_PASSWORD at seed time (D-087, docs/backend/ARCHITECTURE.md §10).
--
-- The rows are the frontend fake API's literals, verbatim
-- (client/src/mocks/seed.js, badges.js, challenges.js, rewards.js): the server
-- confirms the client's working reference rather than inventing a second one.
-- PLAN.md §3.4's older counts (6 categories, 14 services, 25 parts, 4
-- challenges, 6 rewards) predate those literals and are corrected there.
--
-- Idempotent: re-running inserts nothing twice (natural-key guards), so
-- `npm run db:seed` is safe after `db:reset` and on a warm database alike.
-- `point_rules` deliberately gets no rows (D-075).

-- Categories (report §3.12 row 13) and the services that hang off them (row 14).
INSERT INTO categories (name, default_duration_minutes) VALUES
    ('Air conditioning', 120),
    ('Home appliances', 90),
    ('Car repair', 120),
    ('Electrical', 60),
    ('Plumbing', 60)
ON CONFLICT (name) DO NOTHING;

INSERT INTO services (category_id, name, base_price, estimated_duration_minutes)
SELECT c.category_id, v.name, v.base_price, v.estimated_duration_minutes
FROM (VALUES
    ('Air conditioning', 'AC repair',                600,  120),
    ('Air conditioning', 'AC installation',         1500,  240),
    ('Air conditioning', 'AC cleaning',              350,   60),
    ('Home appliances',  'Refrigerator repair',      500,   90),
    ('Home appliances',  'Washing machine repair',   450,   90),
    ('Car repair',       'Brake service',            800,  120),
    ('Car repair',       'Car electrics',            600, NULL),
    ('Car repair',       'Engine diagnostics',       400,   60),
    ('Electrical',       'Wiring and sockets',       300,   60),
    ('Plumbing',         'Leak repair',              250, NULL)
) AS v(category_name, name, base_price, estimated_duration_minutes)
JOIN categories c ON c.name = v.category_name
WHERE NOT EXISTS (
    SELECT 1 FROM services s WHERE s.name = v.name AND s.category_id = c.category_id
);

-- Parts (row 15): catalog rows; which company lists them is demo data.
INSERT INTO parts (name, colour, weight_grams, brand, model_number)
SELECT v.name, v.colour, v.weight_grams, v.brand, v.model_number
FROM (VALUES
    ('Front brake pad set',            NULL,    1800, 'Bosch',       '0 986 494 104'),
    ('Oil filter',                     NULL,     300, 'Mann-Filter', 'W 712/75'),
    ('Iridium spark plug',             NULL,      60, 'NGK',         'ILKAR7B11'),
    ('Car battery 70 Ah',              'Black', 17500, 'Varta',       'E39'),
    ('Air filter',                     NULL,     400, 'Mahle',       'LX 1780'),
    ('Timing belt kit',                NULL,    1600, 'Gates',       'K015603XS'),
    ('H7 headlight bulb',              NULL,      30, 'Philips',     '12972'),
    ('Wiper blade 24 in',              'Black',  250, 'Bosch',       'AP24U'),
    ('AC run capacitor 45/5 µF',       'Silver', 210, 'Titan',       'TPCFU455'),
    ('Compressor contactor 30 A',      NULL,     320, 'Schneider',   'LC1D32'),
    ('Washing machine drain pump',     NULL,     650, 'Askoll',      'M231XP'),
    ('Refrigerator thermostat',        NULL,     150, 'Ranco',       'K59-L1102'),
    ('Washer door seal',               'Grey',  1200, 'Zanussi',     '4071425'),
    ('R410A refrigerant 11.3 kg',      NULL,   13000, 'Chemours',    'Freon 410A'),
    ('Fridge door gasket',             'White',  900, 'Toshiba',     'GR-EF33')
) AS v(name, colour, weight_grams, brand, model_number)
WHERE NOT EXISTS (SELECT 1 FROM parts p WHERE p.name = v.name);

-- Badges (row 28, D-075): category = the account type, metric + threshold make
-- the criteria checkable by sp_award_points; no prerequisites in the seed set.
INSERT INTO badges (name, icon_url, criteria, category, metric, threshold, points_value, tier_label)
VALUES
    ('First Step',       '/badges/first-step.svg',       'Complete your first service or parts order.',                       'customer',   'first_completion',    1,   50, 'Bronze'),
    ('Prime Patron',     '/badges/prime-patron.svg',     'Complete 10 or more booked services.',                              'customer',   'jobs_completed',     10,  200, 'Silver'),
    ('Fair Reviewer',    '/badges/fair-reviewer.svg',    'Write 5 verified reviews.',                                         'customer',   'reviews_written',     5,  100, 'Silver'),
    ('Asset Guardian',   '/badges/asset-guardian.svg',   'Register and service 3 or more assets.',                            'customer',   'assets_serviced',     3,  150, 'Silver'),
    ('Trusted Client',   '/badges/trusted-client.svg',   'Pay on time for 15 or more jobs.',                                  'customer',   'jobs_paid',          15,  500, 'Gold'),
    ('Royal Champion',   '/badges/royal-champion.svg',   'Reach 1,000 lifetime points: every other customer badge.',          'customer',   'lifetime_points',  1000, 1000, 'Royal'),
    ('Verified Pro',     '/badges/verified-pro.svg',     'Have your skills, credentials and background verified.',            'technician', 'verified',            1,  100, 'Bronze'),
    ('Master Fixer',     '/badges/master-fixer.svg',     'Complete 25 or more jobs.',                                         'technician', 'jobs_completed',     25,  300, 'Silver'),
    ('On-Time Champ',    '/badges/on-time-champ.svg',    'Finish 95% or more of your jobs on the booked day.',                'technician', 'on_time_percent',    95,  200, 'Silver'),
    ('Versatile Hand',   '/badges/versatile-hand.svg',   'Complete jobs in 5 different service categories.',                  'technician', 'service_categories',  5,  250, 'Silver'),
    ('5-Star Expert',    '/badges/five-star-expert.svg', 'Get 15 five-star reviews in a row.',                                'technician', 'five_star_streak',   15,  600, 'Gold'),
    ('Legendary Tech',   '/badges/legendary-tech.svg',   'Reach 1,450 lifetime points: every other technician badge.',        'technician', 'lifetime_points',  1450, 1500, 'Royal'),
    ('Certified Vendor', '/badges/certified-vendor.svg', 'Have your business, tax status and credentials verified.',          'company',    'verified',            1,  150, 'Bronze'),
    ('Rapid Dispatch',   '/badges/rapid-dispatch.svg',   'Ship 95% or more of your orders within 24 hours.',                  'company',    'dispatch_24h_percent', 95,  250, 'Silver'),
    ('Inventory Titan',  '/badges/inventory-titan.svg',  'Keep 50 or more parts listed in your catalog.',                     'company',    'active_listings',    50,  200, 'Silver'),
    ('Bulk Fulfiller',   '/badges/bulk-fulfiller.svg',   'Deliver 100 or more part orders.',                                  'company',    'orders_fulfilled',  100,  750, 'Gold'),
    ('Trusted Partner',  '/badges/trusted-partner.svg',  'Keep a 4.8 rating over 50 or more orders, with no disputes lost.',  'company',    'partner_rating',     48,  600, 'Gold'),
    ('Supply Tycoon',    '/badges/supply-tycoon.svg',    'Reach 1,950 lifetime points: every other company badge.',           'company',    'lifetime_points',  1950, 2000, 'Royal')
ON CONFLICT (name) DO NOTHING;

-- Tiers (row 32, §3.12.2): standing only, privileges stay {} (D-075).
INSERT INTO tiers (tier_name, min_lifetime_points, privileges) VALUES
    ('Bronze',    0, '{}'),
    ('Silver',  300, '{}'),
    ('Gold',    800, '{}'),
    ('Royal',  1500, '{}')
ON CONFLICT (tier_name) DO NOTHING;

-- Challenges (row 33): dated relative to the seed day, as in the fake API, so
-- the demo always has some running (mocks/challenges.js day offsets).
INSERT INTO challenges (title, metric, target_value, reward_points, starts_at, ends_at)
SELECT v.title, v.metric, v.target_value, v.reward_points,
       date_trunc('day', now()) + v.from_days * interval '1 day',
       date_trunc('day', now()) + v.to_days   * interval '1 day'
FROM (VALUES
    ('Winter fix-a-thon',   'jobs_completed',    5, 250, -40,   19),
    ('Review rally',        'reviews_written',   3,  60, -30,    9),
    ('Parts run',           'orders_delivered',  2,  80, -40,   19),
    ('Fulfilment sprint',   'orders_fulfilled', 10, 300, -40,   19),
    ('New year rush',       'jobs_completed',    8, 400,  20,   45),
    ('Autumn starter',      'orders_delivered',  1,  40, -120, -60)
) AS v(title, metric, target_value, reward_points, from_days, to_days)
WHERE NOT EXISTS (SELECT 1 FROM challenges c WHERE c.title = v.title);

-- Rewards (row 35, D-075/D-076): what Royal Points buy.
INSERT INTO rewards (name, point_cost, discount_egp, applies_to, stock)
SELECT v.name, v.point_cost, v.discount_egp, v.applies_to, v.stock
FROM (VALUES
    ('EGP 50 off a service',       50,   50, 'services', 100),
    ('EGP 150 off a service',     150,  150, 'services',  50),
    ('EGP 400 off a service',     400,  400, 'services',  20),
    ('EGP 50 off a parts order',   50,   50, 'orders',   100),
    ('EGP 200 off a parts order', 200,  200, 'orders',    50),
    ('EGP 500 off a parts order', 500,  500, 'orders',    20),
    ('EGP 100 payout bonus',      100,  100, 'payouts',   50),
    ('EGP 300 payout bonus',      300,  300, 'payouts',   20)
) AS v(name, point_cost, discount_egp, applies_to, stock)
WHERE NOT EXISTS (SELECT 1 FROM rewards r WHERE r.name = v.name);

-- point_rules (row 30): intentionally no rows (D-075).
