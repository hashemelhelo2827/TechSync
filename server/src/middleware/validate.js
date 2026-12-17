// Body validation. A zod failure becomes the 422 the client's forms expect:
// `{ error: { message, fields } }` with one message per request field.
// `message` is the fake API's top-level message for that endpoint (D-101): a
// string, or a function of the fields for endpoints whose message names the
// field at fault.

import { unprocessable } from '../utils/errors.js';

export const DETAILS_MESSAGE = 'Some details need fixing.';

export function validate(schema, message = DETAILS_MESSAGE) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.body ?? {});

    if (!parsed.success) {
      const fields = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (typeof key === 'string' && !fields[key]) fields[key] = issue.message;
      }
      throw unprocessable(typeof message === 'function' ? message(fields) : message, fields);
    }

    req.body = parsed.data;
    next();
  };
}
