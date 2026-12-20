// The ER model drawn by build.mjs, transcribed from docs/schema/TechSync_Schema_Functionality_Report.md:
// entities and attributes from §3 (names exactly as there), relationships from §4. Foreign keys are left out of
// the attributes: the course draws them only as relationships (docs/requirements/DB_Project.pdf p.6), and they
// appear as arrows on the schema diagram instead. Removed attributes (§3 D→F rows `Number Of Staff`, `Is_Booked`)
// are not drawn. Change the report first, then this file (AGENTS.md §1).
//
// Attribute kinds: key (underlined), partial (dashed underline, weak entities), derived (dashed oval),
// multi (double oval), composite (with its parts). An attribute is a string for a simple one.

const key = (name) => ({ name, kind: 'key' })
const partial = (name) => ({ name, kind: 'partial' })
const derived = (name) => ({ name, kind: 'derived' })
const multi = (name) => ({ name, kind: 'multi' })
const composite = (name, parts) => ({ name, kind: 'composite', parts })

const LOCATION = ['governorate', 'district', 'city', 'street']

// type: strong | weak | associative (an M : N relationship that takes part in another relationship, drawn as a
// diamond in a box). `group` is the §3 subsection, used to order the attribute pages.
export const entities = [
  { name: 'user', group: '3.1 Accounts', attrs: [key('user_id'), 'user_type', key('email'), key('phone_number'), 'hashed_password', composite('user name', ['first name', 'last name']), composite('address', ['governorate', 'district', 'city', 'street']), 'is verified', 'Bio', derived('AverageRating'), 'created_at', 'updated_at', 'is_active'] },
  { name: 'Staff', group: '3.1 Accounts', attrs: ['Role', 'privilege', 'DepartmentShift', 'receiving_bank_label', 'receiving_bank_account', 'receiving_wallet_label', 'receiving_wallet_number'] },
  { name: 'Customer', group: '3.1 Accounts', attrs: ['PreferredLanguage', derived('LoyaltyPoints')] },
  { name: 'TECHNICIAN', group: '3.1 Accounts', attrs: [multi('skill'), multi('qualification'), 'YearsOfExperience', 'IS Active', derived('FinishedJobsCount'), derived('AverageRating cache')] },
  { name: 'company', group: '3.1 Accounts', attrs: [key('company_name'), key('registration_number'), key('tax_number'), key('website'), 'category', 'company_type', composite('OwnerName', ['first name', 'last name'])] },
  { name: 'asset', group: '3.2 Assets', attrs: [key('asset_id'), 'brand', 'model', 'description'] },
  { name: 'Vehicle', group: '3.2 Assets', attrs: [key('plate_number'), 'make', 'model', 'year', 'fuel_type', 'mileage'] },
  { name: 'household_asset', group: '3.2 Assets', attrs: ['appliance_type', 'serial_number'] },
  { name: 'service', group: '3.3 Catalog', attrs: [key('ServiceTypeID'), 'ServiceName', 'BasePrice', 'EstimatedDuration'] },
  { name: 'category', group: '3.3 Catalog', attrs: [key('category_id'), 'CategoryName', 'CategoryEstimatedDuration'] },
  { name: 'Part', group: '3.3 Catalog', attrs: [key('PartId'), 'PartName', composite('Specification', ['colour', 'weight', 'brand', 'model number'])] },
  { name: 'Supplies', type: 'associative', group: '3.3 Catalog', attrs: ['UnitPrice', 'StockQty', 'reorder_level', 'is_listed'] },
  { name: 'TECHNICIAN_SCHEDULE', type: 'weak', group: '3.4 Service flow', attrs: [partial('start_time'), 'end_time', 'is_blocked'] },
  { name: 'service_request', group: '3.4 Service flow', attrs: [key('service_request_id'), 'status', 'type', 'priority_level', composite('Location', LOCATION), 'created_at', 'budget'] },
  { name: 'request_event', group: '3.4 Service flow', attrs: [key('event_id'), 'status', 'happened_at'] },
  { name: 'Bid', group: '3.4 Service flow', attrs: [key('BidId'), 'EstimatedTime', 'Status', 'Type', 'ProposedPrice'] },
  { name: 'Order', group: '3.5 Orders and money', attrs: [key('order_id'), 'order_date', 'total_price', 'status', composite('Location', LOCATION)] },
  { name: 'order_item', type: 'associative', group: '3.5 Orders and money', attrs: ['qty', 'unit_price_at_order'] },
  { name: 'Transaction', group: '3.5 Orders and money', attrs: [key('TransactionID'), 'Amount', 'Time', 'Status', 'PaymentMethod', 'reference_number', derived('PlatformFeeAmount')] },
  { name: 'invoice', group: '3.5 Orders and money', attrs: [key('invoice_id'), 'amount', 'status', 'submitted_at'] },
  { name: 'REVIEW', group: '3.6 Reviews', attrs: [key('REVIEW_id'), 'Rating', 'Comment', 'ReviewDate'] },
  { name: 'ChatSession', group: '3.7 Communication', attrs: [key('session_id'), 'status', 'created_at', 'updated_at'] },
  { name: 'messages', type: 'weak', group: '3.7 Communication', attrs: [partial('message_id'), 'is_read', 'created_at', 'updated_at', 'content', 'sender_role'] },
  { name: 'Badges', group: '3.8 Recognition and Royal Points', attrs: [key('badge_id'), key('BadgeName'), key('IconURL'), key('Criteria'), 'equivalent points', 'category', 'metric', 'threshold', 'tier_label'] },
  { name: 'point_rule', group: '3.8 Recognition and Royal Points', attrs: [key('rule_id'), key('action'), 'base_points', 'daily_cap', 'applies_to_role', 'is_penalty'] },
  { name: 'points_ledger', group: '3.8 Recognition and Royal Points', attrs: [key('ledger_id'), 'delta', 'reason', 'source_type', 'source_id', 'created_at', 'expires_at'] },
  { name: 'tier', group: '3.8 Recognition and Royal Points', attrs: [key('tier_name'), 'min_lifetime_points', 'privileges'] },
  { name: 'challenge', group: '3.8 Recognition and Royal Points', attrs: [key('challenge_id'), 'title', 'metric', 'target_value', 'reward_points', 'starts_at', 'ends_at'] },
  { name: 'reward', group: '3.8 Recognition and Royal Points', attrs: [key('reward_id'), 'name', 'point_cost', 'stock', 'discount_egp', 'applies_to'] },
  { name: 'redemption', type: 'associative', group: '3.8 Recognition and Royal Points', attrs: [key('redemption_id'), 'redeemed_at', 'status'] },
  { name: 'support_ticket', group: '3.9 Support and governance', attrs: [key('ticket_id'), 'ticket_kind', 'subject', 'body', 'status', 'is_escalated', 'created_at', 'closed_at'] },
  { name: 'dispute', group: '3.9 Support and governance', attrs: [key('dispute_id'), 'status', 'resolution', 'resolved_at'] },
  { name: 'audit_log', group: '3.9 Support and governance', attrs: [key('log_id'), 'action', 'entity_name', 'entity_id', 'before', 'after', 'created_at'] },
  { name: 'notification', group: '3.9 Support and governance', attrs: [key('notification_id'), 'kind', 'payload', 'is_read', 'created_at'] },
]

// Specializations (§3.10, §4 "is a"): disjoint (d); `total` = every supertype row is one of the subtypes.
export const specializations = [
  { parent: 'user', children: ['Staff', 'Customer', 'TECHNICIAN', 'company'], total: true },
  { parent: 'asset', children: ['Vehicle', 'household_asset'], total: true },
]

// §4 rows. `ends`: [entity, cardinality, total participation?]. A row that names two pairs (context, settles,
// disputes) is drawn as two relationships of the same name. `identifying` = double diamond. `attrs`: relationship
// attributes (from §4, or from the associative rows of §3: `Manage`, `earns`, `user_challenge`).
// For an associative entity the relationship it realises is the entity itself (its two ends are `realises`).
const R = (name, ends, extra = {}) => ({ name, ends, ...extra })
export const relationships = [
  R('belongs to', [['messages', 'N', true], ['ChatSession', '1']], { identifying: true }),
  R('started by', [['ChatSession', 'N', true], ['user', '1']]),
  R('receiver', [['ChatSession', 'N', true], ['user', '1']]),
  R('earns', [['Badges', 'N'], ['user', 'M']], { attrs: ['earned_date', 'points_awarded', 'source_type', 'source_id'] }),
  R('requires', [['Badges', '1'], ['Badges', 'N']]),
  R('Manage', [['user', 'N'], ['Staff', 'M']], { attrs: ['action', 'changed_at'] }),
  R('Family', [['Customer', 'M'], ['Customer', 'N']]),
  R('owns', [['asset', 'N', true], ['Customer', '1']]),
  R('supplies', [['company', 'M'], ['Part', 'N']], { via: 'Supplies' }),
  R('works for', [['TECHNICIAN', 'N'], ['company', '1']]),
  R('asks to join', [['TECHNICIAN', 'N'], ['company', '1']]),
  R('schedule', [['TECHNICIAN', '1'], ['TECHNICIAN_SCHEDULE', 'N', true]], { identifying: true }),
  R('books', [['TECHNICIAN_SCHEDULE', '1'], ['service_request', '1']]),
  R('RequestSender', [['Customer', '1'], ['service_request', 'N', true]]),
  R('service_for_asset', [['service_request', 'N'], ['asset', '1']]),
  R('classified as', [['service', 'N', true], ['category', '1']]),
  R('RequestsService', [['service_request', 'N', true], ['service', '1']]),
  R('SetBid', [['TECHNICIAN', '1'], ['Bid', 'N', true]]),
  R('ServiceBid', [['service_request', '1'], ['Bid', 'N', true]]),
  R('produces', [['service_request', '1'], ['request_event', 'N', true]]),
  R('caused by', [['request_event', 'N'], ['user', '1']]),
  R('invoices', [['service_request', '1'], ['invoice', '1', true]]),
  R('submitted by', [['invoice', 'N', true], ['TECHNICIAN', '1']]),
  R('writes', [['user', '1'], ['REVIEW', 'N', true]]),
  R('rates (customer)', [['Customer', '1'], ['REVIEW', 'N']]),
  R('rates (technician)', [['TECHNICIAN', '1'], ['REVIEW', 'N']]),
  R('rates (company)', [['company', '1'], ['REVIEW', 'N']]),
  R('rates (part)', [['Part', '1'], ['REVIEW', 'N']]),
  R('rates (service)', [['service', '1'], ['REVIEW', 'N']]),
  R('context', [['REVIEW', 'N'], ['service_request', '1']]),
  R('context', [['REVIEW', 'N'], ['Order', '1']]),
  R('Pays', [['user', '1'], ['Transaction', 'N', true]]),
  R('settles', [['Transaction', '1'], ['service_request', '1']]),
  R('settles', [['Transaction', '1'], ['Order', '1']]),
  R('releases to (company)', [['Transaction', 'N'], ['company', '1']]),
  R('releases to', [['Transaction', 'N'], ['TECHNICIAN', '1']]),
  R('places', [['user', '1'], ['Order', 'N', true]]),
  R('seller', [['company', '1'], ['Order', 'N', true]]),
  R('order_item', [['Order', 'M'], ['Part', 'N']], { via: 'order_item' }),
  R('from inventory', [['order_item', 'N'], ['Supplies', '1']]),
  R('awarded by', [['point_rule', '1'], ['points_ledger', 'N']]),
  R('holds points', [['user', '1'], ['points_ledger', 'N', true]]),
  R('reaches tier', [['user', 'N'], ['tier', '1']]),
  R('joins', [['user', 'N'], ['challenge', 'M']], { attrs: ['progress', 'joined_at', 'completed_at'] }),
  R('redeems', [['user', 'N'], ['reward', 'M']], { via: 'redemption' }),
  R('used on', [['redemption', 'N'], ['Transaction', '1']]),
  R('raises', [['user', '1'], ['support_ticket', 'N', true]]),
  R('handles', [['Staff', '1'], ['support_ticket', 'N']]),
  R('disputes', [['Transaction', '1'], ['dispute', 'N']]),
  R('disputes', [['service_request', '1'], ['dispute', 'N']]),
  R('raised by', [['dispute', 'N', true], ['user', '1']]),
  R('records', [['user', '1'], ['audit_log', 'N']]),
  R('notifies', [['user', '1'], ['notification', 'N', true]]),
]
