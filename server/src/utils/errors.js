// One error type for everything the API says on purpose.
//
// `message` is shown to the user exactly as written (docs/api/CONTRACT.md), so it
// is always a sentence a person can act on. `fields` maps a request body field to
// its own message, which is what a form needs to put the error under the right
// input.

export class AppError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    if (fields && Object.keys(fields).length > 0) this.fields = fields;
  }
}

export const badRequest = (message = 'That request could not be read.') =>
  new AppError(400, message);

export const unauthorized = (message = 'Sign in to continue.') =>
  new AppError(401, message);

export const forbidden = (message = 'Your account may not do that.') =>
  new AppError(403, message);

export const notFound = (message = 'That does not exist.') =>
  new AppError(404, message);

export const conflict = (message, fields) => new AppError(409, message, fields);

export const unprocessable = (message, fields) => new AppError(422, message, fields);
