import { useEffect, useId, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useForm } from 'react-hook-form'
import AddTile from '../../components/ui/AddTile.jsx'
import Field, { SelectField } from '../../components/ui/Field.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Table from '../../components/ui/Table.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { api } from '../../lib/api.js'
import { money, number } from '../../lib/format.js'
import { useApi } from '../../lib/useApi.js'

// Staff catalog manager (D-113): full Add / Edit / Delete for categories,
// services (picking category by name), and master parts catalog.

const TABS = [
  ['categories', 'Categories'],
  ['services', 'Services'],
  ['parts', 'Parts'],
]

function serverErrors(error, setError) {
  const fields = Object.entries(error.fields ?? {})
  if (!fields.length) return setError('root', { message: error.message })
  fields.forEach(([name, message], i) => setError(name, { message }, { shouldFocus: i === 0 }))
}

export default function Catalog() {
  const [params, setParams] = useSearchParams()
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'categories'
  const item = params.get('item')
  const [notice, setNotice] = useState('')

  const open = (id) => setParams((p) => {
    const next = new URLSearchParams(p)
    if (id === null) next.delete('item')
    else next.set('item', String(id))
    return next
  }, { replace: true })

  const pick = (k) => { setNotice(''); setParams(k === 'categories' ? {} : { tab: k }, { replace: true }) }
  const props = { item, open, setNotice }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[44rem] text-sm text-muted">Manage service categories, catalog services, and the master parts list used across requests and company inventories.</p>
        <Segmented label="Show" value={tab} onChange={pick} options={TABS.map(([value, label]) => ({ value, label }))} />
      </div>
      <Notice text={notice} />
      {tab === 'categories' && <Categories {...props} />}
      {tab === 'services' && <Services {...props} />}
      {tab === 'parts' && <Parts {...props} />}
    </div>
  )
}

function Split({ list, editor }) {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_26rem] xl:items-start">
      <div className="flex min-w-0 flex-col gap-4">{list}</div>
      <div className="xl:sticky xl:top-6">{editor}</div>
    </div>
  )
}

function Editor({ title, about, onSubmit, children, errors, submitting, submitLabel, onClose, footer }) {
  const titleId = useId()
  const heading = useRef(null)
  useEffect(() => { heading.current?.focus() }, [])
  return (
    <form noValidate onSubmit={onSubmit} aria-labelledby={titleId} className={`${frame.toolbox} px-6 pt-6 pb-7`}>
      <FrameArt kind="toolbox" />
      <h2 id={titleId} ref={heading} tabIndex={-1} className="scroll-mt-4 text-lg font-semibold focus:outline-none">{title}</h2>
      {about && <p className="mt-1 text-sm text-muted">{about}</p>}
      <div className="mt-5">{children}</div>
      {errors.root && <p role="alert" className="mb-3 text-sm text-danger">{errors.root.message}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={submitting} className={`${button.accent} flex-1`}>{submitting ? 'Saving…' : submitLabel}</button>
        <button type="button" onClick={onClose} className={button.secondary}>Close</button>
      </div>
      {footer}
    </form>
  )
}

function Placeholder({ text }) {
  return (
    <div className="rounded-[20px] border-2 border-dashed border-line px-6 py-10 text-center text-sm text-muted">{text}</div>
  )
}

function DeleteButton({ what, blocked, onDelete }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (blocked) return <p className="mt-4 border-t border-line pt-4 text-xs text-muted">{blocked}</p>
  return (
    <div className="mt-4 border-t border-line pt-4">
      {err && <p role="alert" className="mb-2 text-xs text-danger">{err}</p>}
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            className={`${button.secondary} border-danger text-danger`}
            onClick={async () => {
              setBusy(true); setErr('')
              try { await onDelete() } catch (e) { setErr(e.message || 'Could not delete.') } finally { setBusy(false) }
            }}
          >
            {busy ? 'Deleting…' : `Delete ${what}`}
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirming(false)} className={button.secondary}>Cancel</button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="text-xs font-medium text-danger hover:underline">Delete {what}</button>
      )}
    </div>
  )
}

// --- categories (report §3.12 row 13) ---------------------------------------

function Categories({ item, open, setNotice }) {
  const { data, error, loading, reload } = useApi('/staff/categories')
  if (loading) return <Loading label="Loading categories" />
  if (error) return <LoadError error={error} onRetry={reload} />

  const categories = data.categories
  const selected = item === 'new' ? 'new' : categories.find((c) => String(c.category_id) === item) ?? null

  const columns = [
    { key: 'name', label: 'Category', render: (c) => <span className="font-medium">{c.name}</span> },
    { key: 'default_duration_minutes', label: 'Default duration', align: 'right', render: (c) => `${number(c.default_duration_minutes)} min` },
    { key: 'service_count', label: 'Services', align: 'right', render: (c) => number(c.service_count) },
  ]

  return (
    <Split
      list={(
        <>
          <Table
            caption="Service categories"
            columns={columns}
            rows={categories}
            rowKey={(c) => c.category_id}
            activeKey={selected && selected !== 'new' ? selected.category_id : null}
            onRowClick={(c) => { setNotice(''); open(c.category_id) }}
            empty="No categories yet."
          />
          <AddTile label="Add a category" note="Create a new service category and its fallback duration" onClick={() => { setNotice(''); open('new') }} />
        </>
      )}
      editor={selected ? (
        <CategoryEditor
          key={selected === 'new' ? 'new' : selected.category_id}
          category={selected === 'new' ? null : selected}
          onClose={() => open(null)}
          onSaved={(next, isNew) => { setNotice(isNew ? `Added category ${next.name}.` : `Saved category ${next.name}.`); reload(); open(next.category_id) }}
          onDeleted={(gone) => { setNotice(`Deleted category ${gone.name}.`); reload(); open(null) }}
        />
      ) : <Placeholder text="Pick a category to edit or delete it, or add a new one." />}
    />
  )
}

function CategoryEditor({ category, onClose, onSaved, onDeleted }) {
  const isNew = !category
  const defaults = category
    ? { name: category.name, default_duration_minutes: String(category.default_duration_minutes) }
    : { name: '', default_duration_minutes: '60' }
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ defaultValues: defaults })
  const err = (n) => errors[n]?.message

  const onSubmit = async (values) => {
    try {
      const { category: next } = await api(isNew ? '/staff/categories' : `/staff/categories/${category.category_id}`, {
        method: isNew ? 'POST' : 'PATCH',
        body: { name: values.name, default_duration_minutes: Number(values.default_duration_minutes) },
      })
      onSaved(next, isNew)
    } catch (error) { serverErrors(error, setError) }
  }

  return (
    <Editor
      title={isNew ? 'New category' : category.name}
      about="Services inherit this default duration when they do not set their own."
      onSubmit={handleSubmit(onSubmit)} errors={errors} submitting={isSubmitting} submitLabel={isNew ? 'Add category' : 'Save category'} onClose={onClose}
      footer={!isNew && (
        <DeleteButton
          what={category.name}
          blocked={category.service_count > 0 && `${number(category.service_count)} services belong to this category, so it can’t be deleted yet.`}
          onDelete={async () => { await api(`/staff/categories/${category.category_id}`, { method: 'DELETE' }); onDeleted(category) }}
        />
      )}
    >
      <Field label="Category name" autoComplete="off" error={err('name')} {...register('name')} />
      <Field label="Default duration (minutes)" type="number" inputMode="numeric" min="1" error={err('default_duration_minutes')} {...register('default_duration_minutes')} />
    </Editor>
  )
}

// --- services (report §3.12 row 14) -----------------------------------------

function Services({ item, open, setNotice }) {
  const svcs = useApi('/staff/services')
  const cats = useApi('/staff/categories')
  if (svcs.loading || cats.loading) return <Loading label="Loading services" />
  if (svcs.error) return <LoadError error={svcs.error} onRetry={svcs.reload} />
  if (cats.error) return <LoadError error={cats.error} onRetry={cats.reload} />

  const services = svcs.data.services
  const categories = cats.data.categories
  const selected = item === 'new' ? 'new' : services.find((s) => String(s.service_id) === item) ?? null

  const columns = [
    { key: 'name', label: 'Service', render: (s) => <span className="font-medium">{s.name}</span> },
    { key: 'category_name', label: 'Category', render: (s) => s.category_name },
    { key: 'base_price', label: 'Base price', align: 'right', render: (s) => money(s.base_price) },
    {
      key: 'estimated_duration_minutes',
      label: 'Duration',
      align: 'right',
      render: (s) => (s.estimated_duration_minutes ? `${number(s.estimated_duration_minutes)} min` : `${number(s.default_duration_minutes)} min (default)`),
    },
  ]

  return (
    <Split
      list={(
        <>
          <Table
            caption="Catalog services"
            columns={columns}
            rows={services}
            rowKey={(s) => s.service_id}
            activeKey={selected && selected !== 'new' ? selected.service_id : null}
            onRowClick={(s) => { setNotice(''); open(s.service_id) }}
            empty="No services yet."
          />
          <AddTile label="Add a service" note="Add a maintenance service to the customer catalog" onClick={() => { setNotice(''); open('new') }} />
        </>
      )}
      editor={selected ? (
        <ServiceEditor
          key={selected === 'new' ? 'new' : selected.service_id}
          service={selected === 'new' ? null : selected}
          categories={categories}
          onClose={() => open(null)}
          onSaved={(next, isNew) => { setNotice(isNew ? `Added service ${next.name}.` : `Saved service ${next.name}.`); svcs.reload(); open(next.service_id) }}
          onDeleted={(gone) => { setNotice(`Deleted service ${gone.name}.`); svcs.reload(); open(null) }}
        />
      ) : <Placeholder text="Pick a service to edit or delete it, or add a new service." />}
    />
  )
}

function ServiceEditor({ service, categories, onClose, onSaved, onDeleted }) {
  const isNew = !service
  const defaults = service
    ? {
        name: service.name,
        category_id: String(service.category_id),
        base_price: String(service.base_price),
        estimated_duration_minutes: service.estimated_duration_minutes == null ? '' : String(service.estimated_duration_minutes),
      }
    : { name: '', category_id: '', base_price: '', estimated_duration_minutes: '' }
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ defaultValues: defaults })
  const err = (n) => errors[n]?.message

  const onSubmit = async (values) => {
    try {
      const { service: next } = await api(isNew ? '/staff/services' : `/staff/services/${service.service_id}`, {
        method: isNew ? 'POST' : 'PATCH',
        body: {
          name: values.name,
          category_id: Number(values.category_id),
          base_price: Number(values.base_price),
          estimated_duration_minutes: values.estimated_duration_minutes === '' ? null : Number(values.estimated_duration_minutes),
        },
      })
      onSaved(next, isNew)
    } catch (error) { serverErrors(error, setError) }
  }

  return (
    <Editor
      title={isNew ? 'New service' : service.name}
      about="Customers pick from these services when posting a request or booking a technician."
      onSubmit={handleSubmit(onSubmit)} errors={errors} submitting={isSubmitting} submitLabel={isNew ? 'Add service' : 'Save service'} onClose={onClose}
      footer={!isNew && (
        <DeleteButton
          what={service.name}
          onDelete={async () => { await api(`/staff/services/${service.service_id}`, { method: 'DELETE' }); onDeleted(service) }}
        />
      )}
    >
      <Field label="Service name" autoComplete="off" error={err('name')} {...register('name')} />
      <SelectField
        label="Category"
        placeholder="Pick a category"
        options={categories.map((c) => ({ value: String(c.category_id), label: c.name }))}
        error={err('category_id')}
        {...register('category_id')}
      />
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Field label="Base price (EGP)" type="number" step="0.01" min="0" error={err('base_price')} {...register('base_price')} />
        <Field label="Est. minutes (optional)" type="number" inputMode="numeric" min="1" error={err('estimated_duration_minutes')} {...register('estimated_duration_minutes')} />
      </div>
    </Editor>
  )
}

// --- parts (report §3.12 row 15) --------------------------------------------

function Parts({ item, open, setNotice }) {
  const { data, error, loading, reload } = useApi('/staff/parts')
  if (loading) return <Loading label="Loading parts" />
  if (error) return <LoadError error={error} onRetry={reload} />

  const parts = data.parts
  const selected = item === 'new' ? 'new' : parts.find((p) => String(p.part_id) === item) ?? null

  const columns = [
    { key: 'name', label: 'Part', render: (p) => <span className="font-medium">{p.name}</span> },
    { key: 'brand', label: 'Brand', render: (p) => p.brand || '—' },
    { key: 'model_number', label: 'Model', render: (p) => p.model_number || '—' },
    { key: 'listing_count', label: 'Suppliers', align: 'right', render: (p) => number(p.listing_count) },
  ]

  return (
    <Split
      list={(
        <>
          <Table
            caption="Master parts catalog"
            columns={columns}
            rows={parts}
            rowKey={(p) => p.part_id}
            activeKey={selected && selected !== 'new' ? selected.part_id : null}
            onRowClick={(p) => { setNotice(''); open(p.part_id) }}
            empty="No parts yet."
          />
          <AddTile label="Add a part" note="Add a replacement part to the master catalog" onClick={() => { setNotice(''); open('new') }} />
        </>
      )}
      editor={selected ? (
        <PartEditor
          key={selected === 'new' ? 'new' : selected.part_id}
          part={selected === 'new' ? null : selected}
          onClose={() => open(null)}
          onSaved={(next, isNew) => { setNotice(isNew ? `Added part ${next.name}.` : `Saved part ${next.name}.`); reload(); open(next.part_id) }}
          onDeleted={(gone) => { setNotice(`Deleted part ${gone.name}.`); reload(); open(null) }}
        />
      ) : <Placeholder text="Pick a part to edit or delete it, or add a new part." />}
    />
  )
}

function PartEditor({ part, onClose, onSaved, onDeleted }) {
  const isNew = !part
  const defaults = part
    ? {
        name: part.name,
        brand: part.brand ?? '',
        model_number: part.model_number ?? '',
        colour: part.colour ?? '',
        weight_grams: part.weight_grams == null ? '' : String(part.weight_grams),
      }
    : { name: '', brand: '', model_number: '', colour: '', weight_grams: '' }
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ defaultValues: defaults })
  const err = (n) => errors[n]?.message

  const onSubmit = async (values) => {
    try {
      const { part: next } = await api(isNew ? '/staff/parts' : `/staff/parts/${part.part_id}`, {
        method: isNew ? 'POST' : 'PATCH',
        body: {
          name: values.name,
          brand: values.brand || null,
          model_number: values.model_number || null,
          colour: values.colour || null,
          weight_grams: values.weight_grams === '' ? null : Number(values.weight_grams),
        },
      })
      onSaved(next, isNew)
    } catch (error) { serverErrors(error, setError) }
  }

  return (
    <Editor
      title={isNew ? 'New part' : part.name}
      about="Supplier companies list stock and prices against these master parts."
      onSubmit={handleSubmit(onSubmit)} errors={errors} submitting={isSubmitting} submitLabel={isNew ? 'Add part' : 'Save part'} onClose={onClose}
      footer={!isNew && (
        <DeleteButton
          what={part.name}
          onDelete={async () => { await api(`/staff/parts/${part.part_id}`, { method: 'DELETE' }); onDeleted(part) }}
        />
      )}
    >
      <Field label="Part name" autoComplete="off" error={err('name')} {...register('name')} />
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Field label="Brand" autoComplete="off" error={err('brand')} {...register('brand')} />
        <Field label="Model number" autoComplete="off" error={err('model_number')} {...register('model_number')} />
      </div>
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Field label="Colour" autoComplete="off" error={err('colour')} {...register('colour')} />
        <Field label="Weight (grams)" type="number" inputMode="numeric" min="1" error={err('weight_grams')} {...register('weight_grams')} />
      </div>
    </Editor>
  )
}
