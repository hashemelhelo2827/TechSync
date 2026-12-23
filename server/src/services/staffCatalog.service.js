// Staff CRUD for catalog reference tables (categories, services, parts) and
// gamification configuration tables (tiers, point_rules) — report §3.12 rows
// 13, 14, 15, 30, 32 (D-113). Every table can be added, edited, and deleted
// through the Staff UI without direct database access.

import { pool } from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { conflict, notFound, unprocessable } from '../utils/errors.js';

const ACCOUNT_ROLES = ['customer', 'technician', 'company', 'staff'];
const blank = (v) => v === undefined || v === null || String(v).trim() === '';
const clean = (v) => (blank(v) ? null : String(v).trim());
const int = (v) => (typeof v === 'number' ? v : blank(v) ? NaN : Number(v));
const whole = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const parseId = (v, max = Number.MAX_SAFE_INTEGER) => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n >= 1 && n <= max ? n : 0;
};
const validPrice = (raw, n) =>
  !blank(raw) &&
  /^\d+(?:\.\d{1,2})?$/.test(String(raw).trim()) &&
  Number.isFinite(n) &&
  n >= 0 &&
  n <= 1_000_000;
const plainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const checked = (fields, values) => {
  if (Object.keys(fields).length) throw unprocessable('Check the highlighted fields.', fields);
  return values;
};

async function lockRow(db, table, key, id, missing) {
  const { rows } = await db.query(`SELECT * FROM ${table} WHERE ${key} = $1 FOR UPDATE`, [id]);
  if (!rows[0]) throw notFound(missing);
  return rows[0];
}

const count = async (db, sql, id) => (await db.query(sql, [id])).rows[0].n;

// --- categories (report §3.12 row 13) -------------------------------------

async function checkCategory(db, body, current) {
  const fields = {};
  const v = {
    name: clean(body.name),
    default_duration_minutes: int(body.default_duration_minutes),
  };
  if (!v.name) fields.name = 'Give the category a name.';
  else if (v.name.length > 80) fields.name = 'Keep the name to 80 characters.';
  else if ((await db.query('SELECT 1 FROM categories WHERE lower(name) = lower($1) AND category_id <> $2', [v.name, current?.category_id ?? 0])).rows.length) {
    fields.name = 'Another category already has this name.';
  }
  if (!whole(v.default_duration_minutes, 1, 10_000)) {
    fields.default_duration_minutes = 'Enter whole minutes from 1 to 10,000.';
  }
  return checked(fields, v);
}

export async function listCategories() {
  const { rows } = await pool.query(
    `SELECT c.*, count(s.service_id)::int AS service_count
     FROM categories c
     LEFT JOIN services s ON s.category_id = c.category_id
     GROUP BY c.category_id
     ORDER BY c.name, c.category_id`,
  );
  return { categories: rows };
}

export async function createCategory(body) {
  return withTransaction(async (db) => {
    await db.query('LOCK TABLE categories IN SHARE ROW EXCLUSIVE MODE');
    const v = await checkCategory(db, body);
    const { rows } = await db.query(
      'INSERT INTO categories (name, default_duration_minutes) VALUES ($1, $2) RETURNING *',
      [v.name, v.default_duration_minutes],
    );
    return { category: { ...rows[0], service_count: 0 } };
  });
}

export async function updateCategory(id, body) {
  return withTransaction(async (db) => {
    await db.query('LOCK TABLE categories IN SHARE ROW EXCLUSIVE MODE');
    const current = await lockRow(db, 'categories', 'category_id', parseId(id, 32_767), 'There is no category with that number.');
    const v = await checkCategory(db, { ...current, ...body }, current);
    const { rows } = await db.query(
      'UPDATE categories SET name = $2, default_duration_minutes = $3 WHERE category_id = $1 RETURNING *',
      [current.category_id, v.name, v.default_duration_minutes],
    );
    const service_count = await count(db, 'SELECT count(*)::int AS n FROM services WHERE category_id = $1', current.category_id);
    return { category: { ...rows[0], service_count } };
  });
}

export async function deleteCategory(id) {
  return withTransaction(async (db) => {
    const current = await lockRow(db, 'categories', 'category_id', parseId(id, 32_767), 'There is no category with that number.');
    if (await count(db, 'SELECT count(*)::int AS n FROM services WHERE category_id = $1', current.category_id)) {
      throw conflict('Move or remove the services in this category before deleting it.');
    }
    await db.query('DELETE FROM categories WHERE category_id = $1', [current.category_id]);
  });
}

// --- services (report §3.12 row 14) ---------------------------------------

async function checkService(db, body) {
  const fields = {};
  const v = {
    category_id: int(body.category_id),
    name: clean(body.name),
    base_price: Number(body.base_price),
    estimated_duration_minutes: blank(body.estimated_duration_minutes) ? null : int(body.estimated_duration_minutes),
  };
  if (!whole(v.category_id, 1, 32_767)) fields.category_id = 'Pick a category.';
  else if (!(await db.query('SELECT 1 FROM categories WHERE category_id = $1', [v.category_id])).rows.length) {
    fields.category_id = 'That category does not exist.';
  }
  if (!v.name) fields.name = 'Give the service a name.';
  else if (v.name.length > 100) fields.name = 'Keep the name to 100 characters.';
  if (!validPrice(body.base_price, v.base_price)) {
    fields.base_price = 'Enter a price from 0 with at most two decimals.';
  }
  if (v.estimated_duration_minutes !== null && !whole(v.estimated_duration_minutes, 1, 10_000)) {
    fields.estimated_duration_minutes = 'Leave blank or enter whole minutes from 1 to 10,000.';
  }
  return checked(fields, v);
}

export async function listServices() {
  const { rows } = await pool.query(
    `SELECT s.*, c.name AS category_name, c.default_duration_minutes
     FROM services s
     JOIN categories c ON c.category_id = s.category_id
     ORDER BY c.name, s.name, s.service_id`,
  );
  return { services: rows };
}

export async function createService(body) {
  return withTransaction(async (db) => {
    const v = await checkService(db, body);
    const { rows } = await db.query(
      'INSERT INTO services (category_id, name, base_price, estimated_duration_minutes) VALUES ($1, $2, $3, $4) RETURNING *',
      [v.category_id, v.name, v.base_price, v.estimated_duration_minutes],
    );
    const cat = (await db.query('SELECT name, default_duration_minutes FROM categories WHERE category_id = $1', [v.category_id])).rows[0];
    return { service: { ...rows[0], category_name: cat.name, default_duration_minutes: cat.default_duration_minutes } };
  });
}

export async function updateService(id, body) {
  return withTransaction(async (db) => {
    const current = await lockRow(db, 'services', 'service_id', parseId(id), 'There is no service with that number.');
    const v = await checkService(db, { ...current, ...body });
    const { rows } = await db.query(
      'UPDATE services SET category_id = $2, name = $3, base_price = $4, estimated_duration_minutes = $5 WHERE service_id = $1 RETURNING *',
      [current.service_id, v.category_id, v.name, v.base_price, v.estimated_duration_minutes],
    );
    const cat = (await db.query('SELECT name, default_duration_minutes FROM categories WHERE category_id = $1', [v.category_id])).rows[0];
    return { service: { ...rows[0], category_name: cat.name, default_duration_minutes: cat.default_duration_minutes } };
  });
}

export async function deleteService(id) {
  return withTransaction(async (db) => {
    const current = await lockRow(db, 'services', 'service_id', parseId(id), 'There is no service with that number.');
    if (await count(db, 'SELECT count(*)::int AS n FROM service_requests WHERE service_id = $1', current.service_id)) {
      throw conflict('This service has service requests and cannot be deleted.');
    }
    if (await count(db, 'SELECT count(*)::int AS n FROM reviews WHERE service_id = $1', current.service_id)) {
      throw conflict('This service has reviews and cannot be deleted.');
    }
    await db.query('DELETE FROM services WHERE service_id = $1', [current.service_id]);
  });
}

// --- parts (report §3.12 row 15) ------------------------------------------

function checkPart(body) {
  const fields = {};
  const v = {
    name: clean(body.name),
    colour: clean(body.colour),
    weight_grams: blank(body.weight_grams) ? null : int(body.weight_grams),
    brand: clean(body.brand),
    model_number: clean(body.model_number),
  };
  if (!v.name) fields.name = 'Give the part a name.';
  else if (v.name.length > 120) fields.name = 'Keep the name to 120 characters.';
  if (v.weight_grams !== null && !whole(v.weight_grams, 1, 1_000_000)) {
    fields.weight_grams = 'Leave blank or enter whole grams above 0.';
  }
  return checked(fields, v);
}

export async function listParts() {
  const { rows } = await pool.query(
    `SELECT p.*, count(cp.company_id)::int AS listing_count
     FROM parts p
     LEFT JOIN company_parts cp ON cp.part_id = p.part_id
     GROUP BY p.part_id
     ORDER BY p.name, p.part_id`,
  );
  return { parts: rows };
}

export async function createPart(body) {
  return withTransaction(async (db) => {
    const v = checkPart(body);
    const { rows } = await db.query(
      'INSERT INTO parts (name, colour, weight_grams, brand, model_number) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [v.name, v.colour, v.weight_grams, v.brand, v.model_number],
    );
    return { part: { ...rows[0], listing_count: 0 } };
  });
}

export async function updatePart(id, body) {
  return withTransaction(async (db) => {
    const current = await lockRow(db, 'parts', 'part_id', parseId(id), 'There is no part with that number.');
    const v = checkPart({ ...current, ...body });
    const { rows } = await db.query(
      'UPDATE parts SET name = $2, colour = $3, weight_grams = $4, brand = $5, model_number = $6 WHERE part_id = $1 RETURNING *',
      [current.part_id, v.name, v.colour, v.weight_grams, v.brand, v.model_number],
    );
    const listing_count = await count(db, 'SELECT count(*)::int AS n FROM company_parts WHERE part_id = $1', current.part_id);
    return { part: { ...rows[0], listing_count } };
  });
}

export async function deletePart(id) {
  return withTransaction(async (db) => {
    const current = await lockRow(db, 'parts', 'part_id', parseId(id), 'There is no part with that number.');
    if (await count(db, 'SELECT count(*)::int AS n FROM order_items WHERE part_id = $1', current.part_id)) {
      throw conflict('This part appears in past orders and cannot be deleted.');
    }
    if (await count(db, 'SELECT count(*)::int AS n FROM reviews WHERE part_id = $1', current.part_id)) {
      throw conflict('This part has reviews and cannot be deleted.');
    }
    await db.query('DELETE FROM parts WHERE part_id = $1', [current.part_id]);
  });
}

// --- tiers (report §3.12 row 32) ------------------------------------------

async function checkTier(db, body, current) {
  const fields = {};
  const v = {
    tier_name: clean(body.tier_name),
    min_lifetime_points: int(body.min_lifetime_points),
    privileges: plainObject(body.privileges) ? body.privileges : {},
  };
  if (body.privileges !== undefined && body.privileges !== null && !plainObject(body.privileges)) {
    fields.privileges = 'Privileges must be a JSON object.';
  }
  if (!v.tier_name) fields.tier_name = 'Give the tier a name.';
  else if (v.tier_name.length > 40) fields.tier_name = 'Keep the name to 40 characters.';
  else if ((await db.query('SELECT 1 FROM tiers WHERE lower(tier_name) = lower($1) AND tier_name <> $2', [v.tier_name, current?.tier_name ?? ''])).rows.length) {
    fields.tier_name = 'Another tier already has this name.';
  }
  if (!whole(v.min_lifetime_points, 0, 1_000_000)) {
    fields.min_lifetime_points = 'Enter whole points from 0 to 1,000,000.';
  } else if ((await db.query('SELECT 1 FROM tiers WHERE min_lifetime_points = $1 AND tier_name <> $2', [v.min_lifetime_points, current?.tier_name ?? ''])).rows.length) {
    fields.min_lifetime_points = 'Another tier already uses this threshold.';
  } else if (current && Number(current.min_lifetime_points) === 0 && v.min_lifetime_points > 0) {
    const others = await db.query('SELECT 1 FROM tiers WHERE min_lifetime_points = 0 AND tier_name <> $1 LIMIT 1', [current.tier_name]);
    if (!others.rows[0]) fields.min_lifetime_points = 'Keep one tier starting at 0 points.';
  }
  return checked(fields, v);
}

export async function listTiers() {
  const { rows } = await pool.query('SELECT * FROM tiers ORDER BY min_lifetime_points, tier_name');
  return { tiers: rows };
}

export async function createTier(body) {
  return withTransaction(async (db) => {
    await db.query('LOCK TABLE tiers IN SHARE ROW EXCLUSIVE MODE');
    const v = await checkTier(db, body);
    const { rows } = await db.query(
      'INSERT INTO tiers (tier_name, min_lifetime_points, privileges) VALUES ($1, $2, $3) RETURNING *',
      [v.tier_name, v.min_lifetime_points, JSON.stringify(v.privileges)],
    );
    return { tier: rows[0] };
  });
}

export async function updateTier(name, body) {
  return withTransaction(async (db) => {
    await db.query('LOCK TABLE tiers IN SHARE ROW EXCLUSIVE MODE');
    const current = await lockRow(db, 'tiers', 'tier_name', name, 'There is no tier with that name.');
    const v = await checkTier(db, { ...current, ...body }, current);
    const { rows } = await db.query(
      'UPDATE tiers SET tier_name = $2, min_lifetime_points = $3, privileges = $4 WHERE tier_name = $1 RETURNING *',
      [current.tier_name, v.tier_name, v.min_lifetime_points, JSON.stringify(v.privileges)],
    );
    return { tier: rows[0] };
  });
}

export async function deleteTier(name) {
  return withTransaction(async (db) => {
    const current = await lockRow(db, 'tiers', 'tier_name', name, 'There is no tier with that name.');
    if (Number(current.min_lifetime_points) === 0) {
      const others = await db.query('SELECT 1 FROM tiers WHERE min_lifetime_points = 0 AND tier_name <> $1 LIMIT 1', [current.tier_name]);
      if (!others.rows[0]) throw conflict('Keep at least one base tier starting at 0 points.');
    }
    await db.query('DELETE FROM tiers WHERE tier_name = $1', [current.tier_name]);
  });
}

// --- point_rules (report §3.12 row 30) ------------------------------------

async function checkPointRule(db, body, current) {
  const fields = {};
  const v = {
    action: clean(body.action),
    base_points: int(body.base_points),
    daily_cap: blank(body.daily_cap) ? null : int(body.daily_cap),
    applies_to_role: blank(body.applies_to_role) ? null : String(body.applies_to_role).trim(),
    is_penalty: Boolean(body.is_penalty),
  };
  if (!v.action) fields.action = 'Give the rule an action name.';
  else if (v.action.length > 80) fields.action = 'Keep the action name to 80 characters.';
  else if ((await db.query('SELECT 1 FROM point_rules WHERE lower(action) = lower($1) AND rule_id <> $2', [v.action, current?.rule_id ?? 0])).rows.length) {
    fields.action = 'Another rule already uses this action.';
  }
  if (!whole(v.base_points, -10_000, 10_000)) {
    fields.base_points = 'Enter whole points from -10,000 to 10,000.';
  }
  if (v.daily_cap !== null && !whole(v.daily_cap, 0, 100_000)) {
    fields.daily_cap = 'Leave blank or enter a whole number from 0.';
  }
  if (v.applies_to_role !== null && !ACCOUNT_ROLES.includes(v.applies_to_role)) {
    fields.applies_to_role = 'Pick an account role or leave blank for all.';
  }
  return checked(fields, v);
}

export async function listPointRules() {
  const { rows } = await pool.query('SELECT * FROM point_rules ORDER BY action, rule_id');
  return { rules: rows };
}

export async function createPointRule(body) {
  return withTransaction(async (db) => {
    await db.query('LOCK TABLE point_rules IN SHARE ROW EXCLUSIVE MODE');
    const v = await checkPointRule(db, body);
    const { rows } = await db.query(
      'INSERT INTO point_rules (action, base_points, daily_cap, applies_to_role, is_penalty) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [v.action, v.base_points, v.daily_cap, v.applies_to_role, v.is_penalty],
    );
    return { rule: rows[0] };
  });
}

export async function updatePointRule(id, body) {
  return withTransaction(async (db) => {
    await db.query('LOCK TABLE point_rules IN SHARE ROW EXCLUSIVE MODE');
    const current = await lockRow(db, 'point_rules', 'rule_id', parseId(id, 32_767), 'There is no point rule with that number.');
    const v = await checkPointRule(db, { ...current, ...body }, current);
    const { rows } = await db.query(
      'UPDATE point_rules SET action = $2, base_points = $3, daily_cap = $4, applies_to_role = $5, is_penalty = $6 WHERE rule_id = $1 RETURNING *',
      [current.rule_id, v.action, v.base_points, v.daily_cap, v.applies_to_role, v.is_penalty],
    );
    return { rule: rows[0] };
  });
}

export async function deletePointRule(id) {
  return withTransaction(async (db) => {
    const current = await lockRow(db, 'point_rules', 'rule_id', parseId(id, 32_767), 'There is no point rule with that number.');
    if (await count(db, 'SELECT count(*)::int AS n FROM points_ledger WHERE rule_id = $1', current.rule_id)) {
      throw conflict('Ledger entries reference this rule, so it cannot be deleted.');
    }
    await db.query('DELETE FROM point_rules WHERE rule_id = $1', [current.rule_id]);
  });
}
