// Body validation. A zod failure becomes the 422 the client's forms expect:
// `{ error: { message, fields } }` with one message per request field.

import { unprocessable } from '../utils/errors.js';

export function validate(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.body ?? {});

    if (!parsed.success) {
      const fields = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (typeof key === 'string' && !fields[key]) fields[key] = issue.message;
      }
      throw unprocessable('Please correct the highlighted fields.', fields);
    }

    req.body = parsed.data;
    next();
  };
}
