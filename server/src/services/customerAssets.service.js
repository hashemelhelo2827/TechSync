// Customer assets (vehicles + household_assets, report §3.12 rows 10-12) and
// family_links (§3.12 row 8, C28 canonical pair order) (D-124).

import { pool } from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { conflict, notFound, unprocessable } from '../utils/errors.js';

const blank = (v) => v === undefined || v === null || String(v).trim() === '';
const clean = (v) => (blank(v) ? null : String(v).trim());

const parseId = (raw, msg = 'Invalid id.') => {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw notFound(msg);
  return n;
};

// --- Assets (vehicles + household_assets) ----------------------------------

const ASSET_SELECT = `
  SELECT a.asset_id, a.owner_customer_id, a.brand, a.model, a.description,
         CASE WHEN v.asset_id IS NOT NULL THEN 'vehicle' ELSE 'household' END AS asset_type,
         v.plate_number, v.make, v.model AS vehicle_model, v.year, v.fuel_type, v.mileage,
         h.appliance_type, h.serial_number
  FROM assets a
  LEFT JOIN vehicles v ON v.asset_id = a.asset_id
  LEFT JOIN household_assets h ON h.asset_id = a.asset_id`;

const shapeAsset = (row) => ({
  asset_id: Number(row.asset_id),
  owner_customer_id: Number(row.owner_customer_id),
  asset_type: row.asset_type,
  brand: row.brand,
  model: row.model ?? row.vehicle_model ?? null,
  description: row.description,
  ...(row.asset_type === 'vehicle'
    ? {
        plate_number: row.plate_number,
        make: row.make,
        year: row.year != null ? Number(row.year) : null,
        fuel_type: row.fuel_type,
        mileage: row.mileage != null ? Number(row.mileage) : null,
      }
    : {
        appliance_type: row.appliance_type,
        serial_number: row.serial_number,
      }),
});

export async function listMyAssets(user) {
  const { rows } = await pool.query(
    `${ASSET_SELECT} WHERE a.owner_customer_id = $1 ORDER BY a.asset_id DESC`,
    [user.user_id],
  );
  return { assets: rows.map(shapeAsset) };
}

function validateAsset(body, type) {
  const fields = {};
  if (!['vehicle', 'household'].includes(type)) {
    fields.asset_type = 'Choose vehicle or household.';
    return fields;
  }
  if (type === 'vehicle') {
    if (blank(body.plate_number)) fields.plate_number = 'Enter the license plate number.';
    if (!blank(body.year)) {
      const y = Number(body.year);
      if (!Number.isInteger(y) || y < 1950 || y > 2100) fields.year = 'Enter a valid year (1950–2100).';
    }
    if (!blank(body.mileage)) {
      const m = Number(body.mileage);
      if (!Number.isInteger(m) || m < 0) fields.mileage = 'Enter whole km, 0 or more.';
    }
  } else if (blank(body.appliance_type)) {
    fields.appliance_type = 'Enter the appliance type (e.g. Split AC, Washing machine).';
  }
  return fields;
}

export async function createMyAsset(user, body) {
  const type = typeof body.asset_type === 'string' ? body.asset_type.trim() : body.asset_type;
  const fields = validateAsset(body, type);
  if (Object.keys(fields).length) throw unprocessable('Some details need fixing.', fields);

  return withTransaction(async (client) => {
    if (type === 'vehicle') {
      const plate = clean(body.plate_number);
      const dup = await client.query('SELECT 1 FROM vehicles WHERE lower(plate_number) = lower($1)', [plate]);
      if (dup.rows[0]) throw conflict('A vehicle with this plate number is already registered.', { plate_number: 'Already registered.' });
    } else if (!blank(body.serial_number)) {
      const serial = clean(body.serial_number);
      const dup = await client.query('SELECT 1 FROM household_assets WHERE lower(serial_number) = lower($1)', [serial]);
      if (dup.rows[0]) throw conflict('An appliance with this serial number is already registered.', { serial_number: 'Already registered.' });
    }

    const brand = clean(body.brand) ?? (type === 'vehicle' ? clean(body.make) : null);
    const model = clean(body.model);
    const { rows: inserted } = await client.query(
      `INSERT INTO assets (owner_customer_id, brand, model, description)
       VALUES ($1, $2, $3, $4) RETURNING asset_id`,
      [user.user_id, brand, model, clean(body.description)],
    );
    const assetId = inserted[0].asset_id;

    if (type === 'vehicle') {
      await client.query(
        `INSERT INTO vehicles (asset_id, plate_number, make, model, year, fuel_type, mileage)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          assetId,
          clean(body.plate_number),
          clean(body.make) ?? brand,
          model,
          blank(body.year) ? null : Number(body.year),
          clean(body.fuel_type),
          blank(body.mileage) ? null : Number(body.mileage),
        ],
      );
    } else {
      await client.query(
        `INSERT INTO household_assets (asset_id, appliance_type, serial_number)
         VALUES ($1, $2, $3)`,
        [assetId, clean(body.appliance_type), clean(body.serial_number)],
      );
    }

    await client.query('SELECT sp_award_points($1, $2, NULL, NULL)', [user.user_id, 'asset_registered']);
    const { rows } = await client.query(`${ASSET_SELECT} WHERE a.asset_id = $1`, [assetId]);
    return { asset: shapeAsset(rows[0]) };
  });
}

export async function updateMyAsset(user, id, body) {
  const assetId = parseId(id, 'Asset not found.');
  return withTransaction(async (client) => {
    const { rows: existing } = await client.query(
      `${ASSET_SELECT} WHERE a.asset_id = $1 AND a.owner_customer_id = $2`,
      [assetId, user.user_id],
    );
    if (!existing[0]) throw notFound('Asset not found.');
    const type = existing[0].asset_type;
    const merged = { ...shapeAsset(existing[0]), ...body };
    const fields = validateAsset(merged, type);
    if (Object.keys(fields).length) throw unprocessable('Some details need fixing.', fields);

    if (type === 'vehicle') {
      const plate = clean(merged.plate_number);
      const dup = await client.query(
        'SELECT 1 FROM vehicles WHERE lower(plate_number) = lower($1) AND asset_id <> $2',
        [plate, assetId],
      );
      if (dup.rows[0]) throw conflict('A vehicle with this plate number is already registered.', { plate_number: 'Already registered.' });
    } else if (!blank(merged.serial_number)) {
      const serial = clean(merged.serial_number);
      const dup = await client.query(
        'SELECT 1 FROM household_assets WHERE lower(serial_number) = lower($1) AND asset_id <> $2',
        [serial, assetId],
      );
      if (dup.rows[0]) throw conflict('An appliance with this serial number is already registered.', { serial_number: 'Already registered.' });
    }

    const brand = clean(merged.brand) ?? (type === 'vehicle' ? clean(merged.make) : null);
    const model = clean(merged.model);
    await client.query(
      'UPDATE assets SET brand = $2, model = $3, description = $4 WHERE asset_id = $1',
      [assetId, brand, model, clean(merged.description)],
    );
    if (type === 'vehicle') {
      await client.query(
        `UPDATE vehicles SET plate_number = $2, make = $3, model = $4, year = $5, fuel_type = $6, mileage = $7
         WHERE asset_id = $1`,
        [
          assetId,
          clean(merged.plate_number),
          clean(merged.make) ?? brand,
          model,
          blank(merged.year) ? null : Number(merged.year),
          clean(merged.fuel_type),
          blank(merged.mileage) ? null : Number(merged.mileage),
        ],
      );
    } else {
      await client.query(
        'UPDATE household_assets SET appliance_type = $2, serial_number = $3 WHERE asset_id = $1',
        [assetId, clean(merged.appliance_type), clean(merged.serial_number)],
      );
    }

    await client.query('SELECT sp_award_points($1, $2, NULL, NULL)', [user.user_id, 'asset_registered']);
    const { rows } = await client.query(`${ASSET_SELECT} WHERE a.asset_id = $1`, [assetId]);
    return { asset: shapeAsset(rows[0]) };
  });
}

export async function deleteMyAsset(user, id) {
  const assetId = parseId(id, 'Asset not found.');
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT asset_id FROM assets WHERE asset_id = $1 AND owner_customer_id = $2',
      [assetId, user.user_id],
    );
    if (!rows[0]) throw notFound('Asset not found.');
    const used = await client.query('SELECT 1 FROM service_requests WHERE asset_id = $1 LIMIT 1', [assetId]);
    if (used.rows[0]) {
      throw conflict('This asset is linked to an existing service request and cannot be deleted.');
    }
    await client.query('DELETE FROM assets WHERE asset_id = $1', [assetId]);
  });
}

// --- Family links (C28: customer_a_id < customer_b_id) ---------------------

export async function listMyFamily(user) {
  const { rows } = await pool.query(
    `SELECT u.user_id, u.first_name, u.last_name, u.email, u.phone_number, u.address_governorate
     FROM family_links fl
     JOIN users u ON u.user_id = CASE WHEN fl.customer_a_id = $1 THEN fl.customer_b_id ELSE fl.customer_a_id END
     WHERE (fl.customer_a_id = $1 OR fl.customer_b_id = $1) AND u.is_active
     ORDER BY u.first_name, u.last_name`,
    [user.user_id],
  );
  return { family: rows };
}

export async function addFamilyMember(user, body) {
  const raw = clean(body.identifier);
  if (!raw) throw unprocessable('Enter the family member’s email or phone number.', { identifier: 'Required.' });
  const { rows } = await pool.query(
    `SELECT u.user_id, u.first_name, u.last_name, u.email, u.phone_number, u.address_governorate
     FROM users u JOIN customers c ON c.user_id = u.user_id
     WHERE u.is_active AND (lower(u.email) = lower($1) OR lower(u.phone_number) = lower($1))
     LIMIT 1`,
    [raw],
  );
  const target = rows[0];
  if (!target) {
    throw notFound('No active customer account matches that email or phone number.');
  }
  if (Number(target.user_id) === Number(user.user_id)) {
    throw unprocessable('You cannot add yourself as a family member.', { identifier: 'Enter another customer’s email or phone.' });
  }
  const a = Math.min(Number(user.user_id), Number(target.user_id));
  const b = Math.max(Number(user.user_id), Number(target.user_id));
  const existing = await pool.query(
    'SELECT 1 FROM family_links WHERE customer_a_id = $1 AND customer_b_id = $2',
    [a, b],
  );
  if (existing.rows[0]) {
    throw conflict('This customer is already linked in your family list.');
  }
  await pool.query(
    'INSERT INTO family_links (customer_a_id, customer_b_id) VALUES ($1, $2)',
    [a, b],
  );
  return { member: target };
}

export async function removeFamilyMember(user, id) {
  const otherId = parseId(id, 'Family member not found.');
  const a = Math.min(Number(user.user_id), otherId);
  const b = Math.max(Number(user.user_id), otherId);
  const { rows } = await pool.query(
    'DELETE FROM family_links WHERE customer_a_id = $1 AND customer_b_id = $2 RETURNING customer_a_id',
    [a, b],
  );
  if (!rows[0]) throw notFound('That customer is not in your family list.');
}
