import { useState } from 'react'
import { Car, Home, Pencil, Plus, Trash2, UserPlus, Users } from 'lucide-react'
import MessageLink from '../../components/domain/MessageLink.jsx'
import Field, { SelectField } from '../../components/ui/Field.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { api } from '../../lib/api.js'
import { fullName } from '../../lib/format.js'
import { useApi } from '../../lib/useApi.js'

// Customer assets (vehicles + household_assets, report §3.12 rows 10-12) and
// family_links (§3.12 row 8, C28) (D-124): full Add / Edit / Delete in the GUI.

const FUEL_TYPES = [
  { value: 'petrol', label: 'Petrol' },
  { value: 'diesel', label: 'Diesel' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'electric', label: 'Electric' },
  { value: 'natural_gas', label: 'Natural gas' },
]

const EMPTY_VEHICLE = { asset_type: 'vehicle', plate_number: '', make: '', model: '', year: '', fuel_type: 'petrol', mileage: '', description: '' }
const EMPTY_HOUSEHOLD = { asset_type: 'household', appliance_type: '', brand: '', model: '', serial_number: '', description: '' }

export default function AssetsFamily() {
  const [tab, setTab] = useState('assets')
  const assetsRes = useApi('/me/assets')
  const familyRes = useApi('/me/family')

  const failed = [assetsRes, familyRes].find((p) => p.error && !p.data)
  if (failed) {
    return <LoadError error={failed.error} onRetry={() => { assetsRes.reload(); familyRes.reload() }} />
  }
  if (!assetsRes.data || !familyRes.data) return <Loading label="Loading your assets and family…" />

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Section"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'assets', label: 'My vehicles & appliances', count: assetsRes.data.assets.length },
            { value: 'family', label: 'Family members', count: familyRes.data.family.length },
          ]}
        />
      </div>

      {tab === 'assets' ? (
        <AssetsSection
          assets={assetsRes.data.assets}
          onChanged={(assets) => assetsRes.setData({ assets })}
        />
      ) : (
        <FamilySection
          family={familyRes.data.family}
          onChanged={(family) => familyRes.setData({ family })}
        />
      )}
    </div>
  )
}

function AssetsSection({ assets, onChanged }) {
  const [kind, setKind] = useState('vehicle')
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_VEHICLE)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [notice, setNotice] = useState({ text: '', failed: false })

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const switchKind = (next) => {
    setKind(next)
    setEditingId(null)
    setErrors({})
    setForm(next === 'vehicle' ? EMPTY_VEHICLE : EMPTY_HOUSEHOLD)
  }

  const startEdit = (a) => {
    setEditingId(a.asset_id)
    setKind(a.asset_type)
    setErrors({})
    setNotice({ text: '', failed: false })
    if (a.asset_type === 'vehicle') {
      setForm({
        asset_type: 'vehicle',
        plate_number: a.plate_number ?? '',
        make: a.make ?? a.brand ?? '',
        model: a.model ?? '',
        year: a.year != null ? String(a.year) : '',
        fuel_type: a.fuel_type ?? 'petrol',
        mileage: a.mileage != null ? String(a.mileage) : '',
        description: a.description ?? '',
      })
    } else {
      setForm({
        asset_type: 'household',
        appliance_type: a.appliance_type ?? '',
        brand: a.brand ?? '',
        model: a.model ?? '',
        serial_number: a.serial_number ?? '',
        description: a.description ?? '',
      })
    }
  }

  const cancelEdit = () => {
    setEditingId(null)
    setErrors({})
    setForm(kind === 'vehicle' ? EMPTY_VEHICLE : EMPTY_HOUSEHOLD)
  }

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    setNotice({ text: '', failed: false })
    try {
      if (editingId) {
        const { asset } = await api(`/me/assets/${editingId}`, { method: 'PATCH', body: form })
        onChanged(assets.map((a) => (a.asset_id === asset.asset_id ? asset : a)))
        setEditingId(null)
        setForm(kind === 'vehicle' ? EMPTY_VEHICLE : EMPTY_HOUSEHOLD)
        setNotice({ text: 'Saved changes.', failed: false })
      } else {
        const { asset } = await api('/me/assets', { method: 'POST', body: { ...form, asset_type: kind } })
        onChanged([asset, ...assets])
        setForm(kind === 'vehicle' ? EMPTY_VEHICLE : EMPTY_HOUSEHOLD)
        setNotice({ text: kind === 'vehicle' ? 'Vehicle added. You can now pick it when requesting a repair.' : 'Appliance added.', failed: false })
      }
    } catch (err) {
      setErrors(Object.keys(err.fields ?? {}).length ? err.fields : { root: err.message })
    } finally {
      setBusy(false)
    }
  }

  const remove = async (assetId) => {
    setBusy(true)
    setNotice({ text: '', failed: false })
    try {
      await api(`/me/assets/${assetId}`, { method: 'DELETE' })
      onChanged(assets.filter((a) => a.asset_id !== assetId))
      setConfirmDelete(null)
      if (editingId === assetId) cancelEdit()
      setNotice({ text: 'Asset removed.', failed: false })
    } catch (err) {
      setNotice({ text: err.message, failed: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start">
      <section aria-labelledby="assets-list-title" className={`${frame.clipboard} is-deep`}>
        <FrameArt kind="clipboard" />
        <TileHeader id="assets-list-title" title="Saved vehicles & appliances" count={assets.length} />
        <div className="px-6 pb-2"><Notice {...notice} /></div>
        {assets.length === 0 ? (
          <p className="px-6 pb-6 text-sm text-muted">No vehicles or appliances saved yet. Add a car or appliance on the right so you can attach it to service requests.</p>
        ) : (
          <ul className="flex flex-col gap-2.5 px-4 pb-5">
            {assets.map((a) => (
              <li key={a.asset_id} className="flex flex-wrap items-start justify-between gap-3 rounded-[14px] bg-panel-solid px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {a.asset_type === 'vehicle' ? <Car className="size-4 text-accent-text" aria-hidden="true" /> : <Home className="size-4 text-brass" aria-hidden="true" />}
                    <p className="font-semibold">
                      {a.asset_type === 'vehicle'
                        ? [a.make ?? a.brand, a.model, a.year].filter(Boolean).join(' ') || 'Vehicle'
                        : [a.appliance_type, a.brand, a.model].filter(Boolean).join(' · ')}
                    </p>
                    <Tag tone={a.asset_type === 'vehicle' ? 'accent' : 'brass'}>
                      {a.asset_type === 'vehicle' ? a.plate_number : (a.serial_number || 'Household')}
                    </Tag>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {a.asset_type === 'vehicle'
                      ? [a.fuel_type, a.mileage != null ? `${a.mileage.toLocaleString()} km` : null, a.description].filter(Boolean).join(' · ') || 'No extra notes'
                      : a.description || 'No extra notes'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => startEdit(a)} className={`${button.chip} h-8 px-3 text-xs`}>
                    <Pencil className="size-3" aria-hidden="true" />Edit
                  </button>
                  {confirmDelete === a.asset_id ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => remove(a.asset_id)} className={`${button.danger} h-8 rounded-full px-3 text-xs`}>Confirm</button>
                      <button type="button" onClick={() => setConfirmDelete(null)} className={`${button.chip} h-8 px-3 text-xs`}>Cancel</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setConfirmDelete(a.asset_id)} className="cursor-pointer text-xs font-medium text-danger hover:underline">
                      <Trash2 className="inline size-3.5" aria-hidden="true" /> Delete
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={submit} noValidate className={`${frame.tower} is-deep px-6 py-6`}>
        <FrameArt kind="tower" />
        <h2 className="text-lg font-semibold">{editingId ? 'Edit asset' : 'Add vehicle or appliance'}</h2>
        <p className="mt-1 mb-4 text-xs text-muted">Saved items can be selected when creating a maintenance request.</p>
        {!editingId && (
          <div className="mb-4 flex gap-2">
            <button type="button" onClick={() => switchKind('vehicle')} className={kind === 'vehicle' ? button.smallPrimary : button.small}>
              <Car className="size-3.5" aria-hidden="true" /> Vehicle
            </button>
            <button type="button" onClick={() => switchKind('household')} className={kind === 'household' ? button.smallPrimary : button.small}>
              <Home className="size-3.5" aria-hidden="true" /> Appliance
            </button>
          </div>
        )}
        {kind === 'vehicle' ? (
          <>
            <Field label="Plate number" placeholder="e.g. س ب ج 4821" value={form.plate_number} onChange={set('plate_number')} error={errors.plate_number} />
            <div className="grid gap-x-3 sm:grid-cols-2">
              <Field label="Make / Brand" placeholder="Toyota, Hyundai…" value={form.make} onChange={set('make')} error={errors.make} />
              <Field label="Model" placeholder="Corolla, Elantra…" value={form.model} onChange={set('model')} error={errors.model} />
            </div>
            <div className="grid gap-x-3 sm:grid-cols-2">
              <Field label="Year" inputMode="numeric" placeholder="2020" value={form.year} onChange={set('year')} error={errors.year} />
              <SelectField label="Fuel type" options={FUEL_TYPES} value={form.fuel_type} onChange={set('fuel_type')} error={errors.fuel_type} />
            </div>
            <Field label="Mileage (km)" inputMode="numeric" placeholder="65000" value={form.mileage} onChange={set('mileage')} error={errors.mileage} />
            <Field label="Notes (optional)" placeholder="Color, trim, or recurring issue" value={form.description} onChange={set('description')} />
          </>
        ) : (
          <>
            <Field label="Appliance type" placeholder="Split AC, Washing machine, Fridge…" value={form.appliance_type} onChange={set('appliance_type')} error={errors.appliance_type} />
            <div className="grid gap-x-3 sm:grid-cols-2">
              <Field label="Brand" placeholder="Carrier, LG, Sharp…" value={form.brand} onChange={set('brand')} />
              <Field label="Model" placeholder="OptiMax 1.5 HP…" value={form.model} onChange={set('model')} />
            </div>
            <Field label="Serial number (optional)" value={form.serial_number} onChange={set('serial_number')} error={errors.serial_number} />
            <Field label="Notes (optional)" value={form.description} onChange={set('description')} />
          </>
        )}
        {errors.root && <p role="alert" className="mb-3 text-sm text-danger">{errors.root}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={`${button.accent} flex-1 rounded-full`}>
            <Plus className="size-4" aria-hidden="true" />{busy ? 'Saving…' : editingId ? 'Save changes' : kind === 'vehicle' ? 'Add vehicle' : 'Add appliance'}
          </button>
          {editingId && <button type="button" onClick={cancelEdit} className={button.chip}>Cancel</button>}
        </div>
      </form>
    </div>
  )
}

function FamilySection({ family, onChanged }) {
  const [identifier, setIdentifier] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState({ text: '', failed: false })

  const add = async (e) => {
    e.preventDefault()
    if (!identifier.trim()) { setError('Enter an email or phone number.'); return }
    setBusy(true)
    setError('')
    setNotice({ text: '', failed: false })
    try {
      const { member } = await api('/me/family', { method: 'POST', body: { identifier: identifier.trim() } })
      onChanged([...family, member])
      setIdentifier('')
      setNotice({ text: `${fullName(member)} is now linked as a family member.`, failed: false })
    } catch (err) {
      setError(err.fields?.identifier ?? err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (member) => {
    setBusy(true)
    setNotice({ text: '', failed: false })
    try {
      await api(`/me/family/${member.user_id}`, { method: 'DELETE' })
      onChanged(family.filter((m) => m.user_id !== member.user_id))
      setNotice({ text: `Removed ${fullName(member)} from your family list.`, failed: false })
    } catch (err) {
      setNotice({ text: err.message, failed: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start">
      <section aria-labelledby="family-list-title" className={`${frame.clipboard} is-deep`}>
        <FrameArt kind="clipboard" />
        <TileHeader id="family-list-title" title="Linked family members" count={family.length} />
        <div className="px-6 pb-2"><Notice {...notice} /></div>
        {family.length === 0 ? (
          <p className="px-6 pb-6 text-sm text-muted">No family members linked yet. Add another TechSync customer by their email or phone number.</p>
        ) : (
          <ul className="flex flex-col gap-2.5 px-4 pb-5">
            {family.map((m) => (
              <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-panel-solid px-4 py-3.5 text-sm">
                <div>
                  <p className="flex items-center gap-1.5 font-semibold"><Users className="size-4 text-accent-text" aria-hidden="true" />{fullName(m)}</p>
                  <p className="text-xs text-muted">{m.email} · {m.phone_number}{m.address_governorate ? ` · ${m.address_governorate}` : ''}</p>
                </div>
                <div className="flex items-center gap-2">
                  <MessageLink person={{ ...m, user_type: 'customer' }} />
                  <button type="button" disabled={busy} onClick={() => remove(m)} className="cursor-pointer text-xs font-medium text-danger hover:underline">
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={add} noValidate className={`${frame.tower} is-deep px-6 py-6`}>
        <FrameArt kind="tower" />
        <h2 className="flex items-center gap-2 text-lg font-semibold"><UserPlus className="size-5 text-accent-text" aria-hidden="true" />Add family member</h2>
        <p className="mt-1 mb-4 text-xs text-muted">Link another customer account on TechSync using their email or phone number.</p>
        <Field label="Email or phone number" placeholder="e.g. laila.mansour@techsync.test" value={identifier} onChange={(e) => setIdentifier(e.target.value)} error={error} />
        <button type="submit" disabled={busy} className={`${button.accent} w-full rounded-full`}>
          {busy ? 'Linking…' : 'Link family member'}
        </button>
      </form>
    </div>
  )
}
