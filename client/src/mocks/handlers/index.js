import { accountHandlers } from './account.js'
import { authHandlers } from './auth.js'
import { chatHandlers } from './chats.js'
import { companyHandlers } from './company.js'
import { customerAssetHandlers } from './customerAssets.js'
import { jobHandlers } from './jobs.js'
import { notificationHandlers } from './notifications.js'
import { pointHandlers } from './points.js'
import { reportHandlers } from './reports.js'
import { staffHandlers } from './staff.js'
import { staffCatalogHandlers } from './staffCatalog.js'
import { staffPointHandlers } from './staffPoints.js'
import { technicianHandlers } from './technician.js'

// One file per endpoint group in PLAN.md §4, added as the pages that need them are built.
// Company comes first: `*/technicians` and `*/me` would also match `/companies/me/technicians` and `/companies/me`.
// The staff point rules come before pointHandlers: `*/challenges` would also match `/staff/challenges`.
// The technician's own routes (`/technicians/me/slots`) come before the job loop's `/technicians/:id`.
// Notifications come early: their paths sit under `/me`.
// Staff catalog rules come before technicianHandlers and jobHandlers: `*/parts` and `*/services` would also match `/staff/parts` and `/staff/services`.
export const handlers = [...authHandlers, ...notificationHandlers, ...companyHandlers, ...customerAssetHandlers, ...staffCatalogHandlers, ...technicianHandlers, ...accountHandlers, ...jobHandlers, ...reportHandlers, ...staffHandlers, ...staffPointHandlers, ...pointHandlers, ...chatHandlers]
