// `npm run db:create`
//
// Creates the development and test databases if they are missing. It needs the
// application role to own them, which `db:create` arranges; if the role lacks
// CREATEDB the failure message prints the two statements for a superuser.

import { config, ensureDatabase, fail, log } from './_shared.js';

try {
  for (const name of [config.database, config.testDatabase].filter(Boolean)) {
    const { created } = await ensureDatabase(name);
    log('create', created ? `created ${name}` : `already there ${name}`);
  }
} catch (error) {
  fail('create', error);
}
