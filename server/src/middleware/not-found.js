// Unknown endpoint. Reached only after every router has declined the request.

import { notFound } from '../utils/errors.js';

export function notFoundHandler(req, _res, next) {
  next(notFound(`There is no endpoint at ${req.method} ${req.path}.`));
}
