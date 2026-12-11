// Which area of the app a signed-in user belongs to. Account types: report §3.12.2 users.user_type;
// admin and support are both staff, told apart by staff.role (PLAN.md W2).
export const AREA_PATHS = {
  customer: '/customer',
  technician: '/technician',
  company: '/company',
  admin: '/staff',
  support: '/support',
}

export const areaOf = (user) =>
  user.user_type === 'staff' ? (user.role === 'support' ? 'support' : 'admin') : user.user_type

export const homeFor = (user) => AREA_PATHS[areaOf(user)]

// companies.company_type gates what a company can do (report §2.7, PLAN.md §8 item 2).
export const employsTechnicians = (user) => ['technician_only', 'both'].includes(user.company_type)
export const sellsParts = (user) => ['supplier_only', 'both'].includes(user.company_type)
