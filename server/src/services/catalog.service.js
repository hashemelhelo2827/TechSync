// The service catalog for the request form (docs/api/CONTRACT.md "GET
// /services", D-044): POST /requests needs a service_id, so the form reads
// the catalog first. Any signed-in account may read it.

import { pool } from '../db/pool.js';

export async function getServices(db = pool) {
  const [categories, services] = await Promise.all([
    db.query(
      'SELECT category_id, name, default_duration_minutes FROM categories ORDER BY category_id',
    ),
    db.query(
      `SELECT service_id, category_id, name, base_price, estimated_duration_minutes
       FROM services ORDER BY service_id`,
    ),
  ]);

  return { categories: categories.rows, services: services.rows };
}
