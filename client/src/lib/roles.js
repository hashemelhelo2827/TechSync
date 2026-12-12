// Which area of the app a signed-in user belongs to. Account types: report §3.12.2 users.user_type.
// Every staff account uses one area, whatever its staff.role: admin and support work were merged into one
// staff user (DECISIONS D-059). The area keeps the key `admin` because its illustration is filed under it.
export const AREA_PATHS = {
  customer: '/customer',
  technician: '/technician',
  company: '/company',
  admin: '/staff',
}

export const areaOf = (user) => (user.user_type === 'staff' ? 'admin' : user.user_type)

export const homeFor = (user) => AREA_PATHS[areaOf(user)]

// companies.company_type gates what a company can do (report §2.7, PLAN.md §8 item 2).
export const employsTechnicians = (user) => ['technician_only', 'both'].includes(user.company_type)
export const sellsParts = (user) => ['supplier_only', 'both'].includes(user.company_type)
