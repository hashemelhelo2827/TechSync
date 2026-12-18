// Request bodies for notifications (docs/api/CONTRACT.md "Notifications";
// D-106). Messages mirror the fake API's (client/src/mocks/handlers/notifications.js).

import { z } from 'zod';

export const markNotificationSchema = z.object({
  is_read: z.boolean({ message: 'Send true or false.' }),
});
