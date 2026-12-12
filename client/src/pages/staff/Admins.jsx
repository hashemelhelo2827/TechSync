import { useState } from 'react'
import { Link } from 'react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Field from '../../components/ui/Field.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Table from '../../components/ui/Table.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { api } from '../../lib/api.js'
import { useAuth } from '../../lib/auth/context.js'
import { dateShort, fullName, statusLabel } from '../../lib/format.js'
import { adminSchema } from '../../lib/validation/staff.js'
import { useApi } from '../../lib/useApi.js'

// Admin functionality 2 (report §2.5): the staff accounts, and adding an admin. Support and admin are one staff
// account since D-059, so every new account gets the role 'admin' (report §3.12.2 staff.role). The form stands in
// the cog tower, the vertical sheet's frame for a short column of fields (DECISIONS D-063).
// GET /staff/users?type=staff, POST /staff/admins.

const EMPTY = { first_name: '', last_name: '', email: '', phone_number: '', department_shift: '', password: '', confirm: '' }

export default function Admins() {
  const { user: me } = useAuth()
  const res = useApi('/staff/users?type=staff')
  const [notice, setNotice] = useState('')
  if (res.error && !res.data) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data) return <Loading label="Loading staff accounts…" />

  const added = (user) => {
    res.setData((d) => ({ users: [...d.users, user] }))
    setNotice(`${fullName(user)} can now sign in with the email and password you set.`)
  }

  const columns = [
    {
      key: 'name', header: 'Name', sort: (u) => fullName(u),
      cell: (u) => (
        <Link to={`/staff/users?type=staff&user=${u.user_id}`} className="font-medium underline-offset-2 hover:underline">
          {fullName(u)}{u.user_id === me.user_id && <span className="font-normal text-muted"> (you)</span>}
        </Link>
      ),
    },
    { key: 'email', header: 'Email', sort: (u) => u.email, cell: (u) => u.email },
    { key: 'role', header: 'Role', sort: (u) => u.role ?? '', cell: (u) => statusLabel(u.role ?? 'admin') },
    { key: 'shift', header: 'Shift', sort: (u) => u.department_shift ?? '', cell: (u) => u.department_shift || <span className="text-muted">Not given</span> },
    { key: 'joined', header: 'Added', sort: (u) => u.created_at, cell: (u) => dateShort(u.created_at) },
    { key: 'state', header: 'State', sort: (u) => (u.is_active ? 1 : 0), cell: (u) => (u.is_active ? <StatusBadge tone="good" label="Active" /> : <StatusBadge tone="critical" label="Disabled" />) },
  ]

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start">
      <div className="flex min-w-0 flex-col gap-3">
        <p className="max-w-prose text-sm text-muted">Everyone who can open the staff desk. Each one answers tickets, decides disputes and runs reports.</p>
        <Table caption="Staff accounts" columns={columns} rows={res.data.users} rowKey={(u) => u.user_id} initialSort={{ key: 'joined', dir: 'asc' }} empty="No staff accounts." />
        <Notice text={notice} />
      </div>
      <AddAdmin onAdded={added} />
    </div>
  )
}

function AddAdmin({ onAdded }) {
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(adminSchema), defaultValues: EMPTY })
  const err = (n) => errors[n]?.message

  const onSubmit = async ({ confirm: _confirm, ...values }) => {
    try {
      const { user } = await api('/staff/admins', { method: 'POST', body: values })
      reset(EMPTY)
      onAdded(user)
    } catch (error) {
      const fields = Object.entries(error.fields ?? {})
      if (!fields.length) return setError('root', { message: error.message })
      fields.forEach(([name, message], i) => setError(name, { message }, { shouldFocus: i === 0 }))
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} aria-labelledby="add-admin-title" className={`${frame.tower} is-deep px-6 py-6`}>
      <FrameArt kind="tower" />
      <h2 id="add-admin-title" className="text-lg font-semibold">Add an admin</h2>
      <p className="mt-1 mb-5 text-sm text-muted">They sign in with this email and password, and see the same staff desk you do.</p>
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Field label="First name" autoComplete="off" error={err('first_name')} {...register('first_name')} />
        <Field label="Last name" autoComplete="off" error={err('last_name')} {...register('last_name')} />
      </div>
      <Field label="Email" type="email" autoComplete="off" error={err('email')} {...register('email')} />
      <Field label="Phone number" type="tel" inputMode="tel" error={err('phone_number')} {...register('phone_number')} />
      <Field label="Shift (optional)" placeholder="Morning, 8:00 to 16:00" error={err('department_shift')} {...register('department_shift')} />
      <Field label="Password" type="password" autoComplete="new-password" hint="At least 8 characters. Share it with them privately." error={err('password')} {...register('password')} />
      <Field label="Type the password again" type="password" autoComplete="new-password" error={err('confirm')} {...register('confirm')} />
      {errors.root && <p role="alert" className="mb-3 text-sm text-danger">{errors.root.message}</p>}
      <button type="submit" disabled={isSubmitting} className={`${button.accent} w-full`}>{isSubmitting ? 'Adding…' : 'Add admin'}</button>
    </form>
  )
}
