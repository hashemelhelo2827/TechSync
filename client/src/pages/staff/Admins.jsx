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

// Admin functionality 2 (report §2.5, D-116): only admins can add (admin or support) or delete staff accounts.
// Support staff can view the list but cannot add or remove accounts.
// GET /staff/users?type=staff, POST /staff/admins, DELETE /staff/admins/:id.

const EMPTY = { first_name: '', last_name: '', email: '', phone_number: '', is_admin: false, department_shift: '', password: '', confirm: '' }

export default function Admins() {
  const { user: me } = useAuth()
  const isAdmin = me.role === 'admin'
  const res = useApi('/staff/users?type=staff')
  const [notice, setNotice] = useState('')
  const [confirmId, setConfirmId] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [deleteErr, setDeleteErr] = useState('')
  if (res.error && !res.data) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data) return <Loading label="Loading staff accounts…" />

  const added = (user) => {
    res.setData((d) => ({ users: [...d.users, user] }))
    setNotice(`${fullName(user)} (${statusLabel(user.role ?? 'admin')}) can now sign in with the email and password you set.`)
  }

  const remove = async (u) => {
    setBusyId(u.user_id)
    setDeleteErr('')
    try {
      await api(`/staff/admins/${u.user_id}`, { method: 'DELETE' })
      res.setData((d) => ({ users: d.users.filter((x) => x.user_id !== u.user_id) }))
      setConfirmId(null)
      setNotice(`Removed staff account ${fullName(u)}.`)
    } catch (err) {
      setDeleteErr(err.message)
    } finally {
      setBusyId(null)
    }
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
    ...(isAdmin ? [{
      key: 'actions', header: '', align: 'right',
      cell: (u) => (u.user_id === me.user_id ? null : confirmId === u.user_id ? (
        <span className="inline-flex items-center gap-1.5">
          <button type="button" disabled={busyId === u.user_id} onClick={() => remove(u)} className={`${button.small} border-danger text-danger`}>
            {busyId === u.user_id ? 'Deleting…' : 'Confirm'}
          </button>
          <button type="button" onClick={() => setConfirmId(null)} className={button.small}>Cancel</button>
        </span>
      ) : (
        <button type="button" onClick={() => { setDeleteErr(''); setConfirmId(u.user_id) }} className="cursor-pointer text-xs font-medium text-danger hover:underline">
          Delete
        </button>
      )),
    }] : []),
  ]

  return (
    <div className={`grid grid-cols-1 gap-6 ${isAdmin ? 'xl:grid-cols-[minmax(0,1fr)_24rem]' : ''} xl:items-start`}>
      <div className="flex min-w-0 flex-col gap-3">
        <p className="max-w-prose text-sm text-muted">
          Everyone who can open the staff desk.
          {!isAdmin && ' Only admins can add or remove staff accounts.'}
        </p>
        {deleteErr && <p role="alert" className="text-sm text-danger">{deleteErr}</p>}
        <Table caption="Staff accounts" columns={columns} rows={res.data.users} rowKey={(u) => u.user_id} initialSort={{ key: 'joined', dir: 'asc' }} empty="No staff accounts." />
        <Notice text={notice} />
      </div>
      {isAdmin && <AddAdmin onAdded={added} />}
    </div>
  )
}

function AddAdmin({ onAdded }) {
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(adminSchema), defaultValues: EMPTY })
  const err = (n) => errors[n]?.message

  const onSubmit = async ({ confirm: _confirm, is_admin, ...values }) => {
    try {
      const { user } = await api('/staff/admins', {
        method: 'POST',
        body: { ...values, is_admin: Boolean(is_admin), role: is_admin ? 'admin' : 'support' },
      })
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
      <h2 id="add-admin-title" className="text-lg font-semibold">Add staff account</h2>
      <p className="mt-1 mb-5 text-sm text-muted">Create an admin or support account. Only admins can add or delete staff.</p>
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Field label="First name" autoComplete="off" error={err('first_name')} {...register('first_name')} />
        <Field label="Last name" autoComplete="off" error={err('last_name')} {...register('last_name')} />
      </div>
      <Field label="Email" type="email" autoComplete="off" error={err('email')} {...register('email')} />
      <Field label="Phone number" type="tel" inputMode="tel" error={err('phone_number')} {...register('phone_number')} />
      <label className="mb-4 flex cursor-pointer items-start gap-3 rounded-md border border-line bg-card px-3 py-2.5 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-accent" {...register('is_admin')} />
        <span>
          <span className="block font-medium">Admin account</span>
          <span className="block text-xs text-muted">Checked = Admin (can add/delete staff). Unchecked = Support.</span>
        </span>
      </label>
      <Field label="Shift (optional)" placeholder="Morning, 8:00 to 16:00" error={err('department_shift')} {...register('department_shift')} />
      <Field label="Password" type="password" autoComplete="new-password" hint="At least 8 characters. Share it with them privately." error={err('password')} {...register('password')} />
      <Field label="Type the password again" type="password" autoComplete="new-password" error={err('confirm')} {...register('confirm')} />
      {errors.root && <p role="alert" className="mb-3 text-sm text-danger">{errors.root.message}</p>}
      <button type="submit" disabled={isSubmitting} className={`${button.accent} w-full`}>{isSubmitting ? 'Adding…' : 'Add staff account'}</button>
    </form>
  )
}
