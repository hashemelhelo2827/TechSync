// The single place that decides what a client sees when something fails.
//
// Two inputs reach it: an `AppError` the application raised on purpose, and a
// PostgreSQL error. A database error is translated here rather than in every
// service, because the constraint names already say which rule failed
// (report §7.1, `uq_<table>_<columns>`).

import { AppError, badRequest, conflict, forbidden, unprocessable } from '../utils/errors.js';

/** A UNIQUE violation names the column the form should highlight. */
const UNIQUE_FIELDS = {
  uq_users_email: 'email',
  uq_users_phone_number: 'phone_number',
  uq_companies_company_name: 'company_name',
  uq_companies_registration_number: 'registration_number',
  uq_companies_tax_number: 'tax_number',
  uq_companies_website: 'website',
  uq_vehicles_plate_number: 'plate_number',
  uq_household_assets_serial_number: 'serial_number',
  uq_categories_name: 'name',
  uq_technician_slots_technician_id_start_time: 'start_time',
  uq_service_requests_slot_id: 'slot_id',
  uq_badges_name: 'name',
  uq_badges_icon_url: 'icon_url',
  uq_badges_criteria: 'criteria',
  uq_point_rules_action: 'action',
  uq_tiers_min_lifetime_points: 'min_lifetime_points',
  uq_redemptions_payment_id_user_id: 'redemption_id',
};

const label = (field) => field.replaceAll('_', ' ');

function fromPostgres(error) {
  switch (error.code) {
    case '23505': {
      const field = UNIQUE_FIELDS[error.constraint];
      if (!field) return conflict('That value is already taken.');
      return conflict(`That ${label(field)} is already in use.`, {
        [field]: `This ${label(field)} is already in use.`,
      });
    }
    case '23514':
      return unprocessable('One of those values is not allowed.');
    case '23503':
      return conflict('That refers to something that no longer exists.');
    case '23P01':
      // An EXCLUDE violation: two of a technician's slots cannot overlap (C09).
      return conflict('This overlaps a time you already have.', {
        start_time: 'This overlaps a time you already have.',
      });
    case '23502': {
      const field = error.column;
      return unprocessable('A required value is missing.', field ? { [field]: 'This is required.' } : undefined);
    }
    case '22P02':
      return unprocessable('One of those values is in the wrong format.');
    case '22001':
      return unprocessable('One of those values is too long.');
    case '42501':
      return forbidden('The server may not do that.');
    default:
      return null;
  }
}

function asAppError(error) {
  if (error instanceof AppError) return error;

  // express.json() rejects a malformed body before any route sees it.
  if (error?.type === 'entity.parse.failed') return badRequest('That request was not valid JSON.');
  if (error?.type === 'entity.too.large') return badRequest('That request is too large.');

  return fromPostgres(error) ?? new AppError(500, 'Something went wrong on our side. Please try again.');
}

// eslint-disable-next-line no-unused-vars -- Express recognises the handler by its four parameters.
export function errorHandler(error, req, res, next) {
  const appError = asAppError(error);

  if (appError.status >= 500) {
    console.error(`[api] ${req.method} ${req.originalUrl} -> ${appError.status}`);
    console.error(error);
  }

  const body = { error: { message: appError.message } };
  if (appError.fields) body.error.fields = appError.fields;

  res.status(appError.status).json(body);
}
