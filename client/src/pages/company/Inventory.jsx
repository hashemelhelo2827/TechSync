import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Pencil, Plus, Search } from 'lucide-react'
import Field from '../../components/ui/Field.jsx'
import Modal from '../../components/ui/Modal.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Table from '../../components/ui/Table.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { isLow } from '../../lib/company.js'
import { money, number } from '../../lib/format.js'
import { useApi } from '../../lib/useApi.js'
import { newPartSchema, stockSchema } from '../../lib/validation/company.js'

// Company functionalities 3–5 (report §2.4): the parts a company sells, their price and stock, and the
// reorder level under which a part counts as low. GET/PUT /companies/me/inventory, POST /companies/me/parts.

function stockState(item) {
  if (item.stock_qty === 0) return <StatusBadge label="Out of stock" tone="critical" />
  if (isLow(item)) return <StatusBadge label="Low" tone="warning" />
  return null
}

export default function Inventory() {
  const { data, error, loading, reload, setData } = useApi('/companies/me/inventory')
  const [query, setQuery] = useState('')
  const [show, setShow] = useState('all')
  const [editing, setEditing] = useState(null)
  const [adding, setAdding] = useState(false)
  const [notice, setNotice] = useState('')

  const items = useMemo(() => data?.items ?? [], [data])
  const counts = { all: items.length, low: items.filter(isLow).length, hidden: items.filter((i) => !i.is_listed).length }
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items
      .filter((i) => show === 'all' || (show === 'low' ? isLow(i) : !i.is_listed))
      .filter((i) => !q || [i.name, i.brand, i.model_number].some((v) => v?.toLowerCase().includes(q)))
  }, [items, query, show])

  if (error && !data) return <LoadError error={error} onRetry={reload} />
  if (loading && !data) return <Loading label="Loading your inventory…" />

  const replace = (item) => setData((d) => ({ items: d.items.map((i) => (i.part_id === item.part_id ? item : i)) }))
  const add = (item) => setData((d) => ({ items: [...d.items, item] }))

  const columns = [
    {
      key: 'name', header: 'Part', sort: (i) => i.name,
      cell: (i) => (
        <div className="min-w-48">
          <p className="font-medium">{i.name}</p>
          {(i.brand || i.model_number) && <p className="text-xs text-muted">{[i.brand, i.model_number].filter(Boolean).join(', ')}</p>}
        </div>
      ),
    },
    { key: 'price', header: 'Unit price', align: 'right', sort: (i) => i.unit_price, cell: (i) => money(i.unit_price) },
    {
      key: 'stock', header: 'In stock', align: 'right', sort: (i) => i.stock_qty,
      cell: (i) => <span className="inline-flex items-center justify-end gap-2">{stockState(i)}{number(i.stock_qty)}</span>,
    },
    { key: 'reorder', header: 'Reorder at', align: 'right', sort: (i) => i.reorder_level, cell: (i) => number(i.reorder_level) },
    {
      key: 'listed', header: 'In catalog',
      cell: (i) => (i.is_listed ? <StatusBadge label="Listed" tone="good" /> : <StatusBadge label="Hidden" tone="neutral" />),
    },
    {
      key: 'edit', header: <span className="sr-only">Actions</span>, align: 'right',
      cell: (i) => (
        <button type="button" onClick={() => setEditing(i)} className={button.small} aria-label={`Edit ${i.name}`}>
          <Pencil aria-hidden="true" /> Edit
        </button>
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative w-full sm:w-72">
          <span className="sr-only">Search parts</span>
          <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, brand or model"
            className="h-10 w-full rounded-full bg-card pr-4 pl-10 text-sm shadow-tile dark:shadow-none dark:ring-1 dark:ring-line placeholder:text-muted/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          />
        </label>
        <Segmented
          label="Show"
          value={show}
          onChange={setShow}
          options={[
            { value: 'all', label: 'All', count: counts.all },
            { value: 'low', label: 'Low stock', count: counts.low },
            { value: 'hidden', label: 'Hidden', count: counts.hidden },
          ]}
        />
        <button type="button" onClick={() => setAdding(true)} className={`${button.primary} rounded-full px-5 sm:ml-auto`}>
          <Plus className="size-4" aria-hidden="true" /> Add part
        </button>
      </div>

      <p role="status" className="text-sm text-muted empty:hidden">{notice}</p>

      <Table
        caption="Your inventory"
        columns={columns}
        rows={visible}
        rowKey={(i) => i.part_id}
        initialSort={{ key: 'name', dir: 'asc' }}
        empty={items.length ? 'No parts match. Clear the search or choose All.' : 'Your inventory is empty. Add the first part you sell.'}
      />

      <Modal open={Boolean(editing)} title={editing ? `Edit ${editing.name}` : ''} description="Price and stock show in the catalog straight away." onClose={() => setEditing(null)}>
        {editing && (
          <StockForm
            item={editing}
            onCancel={() => setEditing(null)}
            onSaved={(item) => { replace(item); setEditing(null); setNotice(`Saved ${item.name}.`) }}
          />
        )}
      </Modal>
      <Modal open={adding} title="Add a part" description="It joins your catalog with this price and stock." onClose={() => setAdding(false)} wide>
        {adding && (
          <NewPartForm
            onCancel={() => setAdding(false)}
            onSaved={(item) => { add(item); setAdding(false); setNotice(`Added ${item.name} to your inventory.`) }}
          />
        )}
      </Modal>
    </div>
  )
}

// Field errors from the server land under their field; anything else above the buttons.
const showServerError = (setError) => (error) => {
  const fields = Object.entries(error.fields ?? {})
  if (!fields.length) return setError('root', { message: error.message })
  fields.forEach(([name, message], i) => setError(name, { message }, { shouldFocus: i === 0 }))
}

function StockForm({ item, onSaved, onCancel }) {
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(stockSchema),
    defaultValues: { unit_price: String(item.unit_price), stock_qty: String(item.stock_qty), reorder_level: String(item.reorder_level), is_listed: item.is_listed },
  })
  const onSubmit = async (values) => {
    try {
      const { item: saved } = await api('/companies/me/inventory', { method: 'PUT', body: { part_id: item.part_id, ...values } })
      onSaved(saved)
    } catch (error) { showServerError(setError)(error) }
  }
  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)}>
      <StockFields register={register} errors={errors} />
      <FormButtons errors={errors} isSubmitting={isSubmitting} onCancel={onCancel} submit="Save changes" />
    </form>
  )
}

function NewPartForm({ onSaved, onCancel }) {
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(newPartSchema),
    defaultValues: { name: '', brand: '', model_number: '', colour: '', weight_grams: '', unit_price: '', stock_qty: '', reorder_level: '', is_listed: true },
  })
  const onSubmit = async (values) => {
    try {
      const { item } = await api('/companies/me/parts', { method: 'POST', body: values })
      onSaved(item)
    } catch (error) { showServerError(setError)(error) }
  }
  const err = (n) => errors[n]?.message
  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)}>
      <Field label="Part name" placeholder="Front brake pad set" error={err('name')} {...register('name')} />
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label="Brand (optional)" placeholder="Bosch" error={err('brand')} {...register('brand')} />
        <Field label="Model number (optional)" hint="With the brand, it tells us if another seller lists the same part." error={err('model_number')} {...register('model_number')} />
        <Field label="Colour (optional)" error={err('colour')} {...register('colour')} />
        <Field label="Weight in grams (optional)" inputMode="numeric" error={err('weight_grams')} {...register('weight_grams')} />
      </div>
      <div className="mt-1 border-t border-line pt-4">
        <StockFields register={register} errors={errors} />
      </div>
      <FormButtons errors={errors} isSubmitting={isSubmitting} onCancel={onCancel} submit="Add part" />
    </form>
  )
}

function StockFields({ register, errors }) {
  const err = (n) => errors[n]?.message
  return (
    <>
      <div className="grid gap-x-4 sm:grid-cols-3">
        <Field label="Unit price (EGP)" inputMode="decimal" error={err('unit_price')} {...register('unit_price')} />
        <Field label="In stock" inputMode="numeric" error={err('stock_qty')} {...register('stock_qty')} />
        <Field label="Reorder at" inputMode="numeric" hint="At or below this, the part shows as low." error={err('reorder_level')} {...register('reorder_level')} />
      </div>
      <label className="mb-2 flex cursor-pointer items-center gap-2.5 text-sm">
        <input type="checkbox" className="size-4 accent-ink" {...register('is_listed')} />
        Show in the parts catalog
      </label>
    </>
  )
}

function FormButtons({ errors, isSubmitting, onCancel, submit }) {
  return (
    <>
      {errors.root && <p role="alert" className="mt-3 text-sm text-danger">{errors.root.message}</p>}
      <div className="mt-5 flex justify-end gap-3">
        <button type="button" onClick={onCancel} className={button.secondary}>Cancel</button>
        <button type="submit" disabled={isSubmitting} className={button.primary}>{isSubmitting ? 'Saving…' : submit}</button>
      </div>
    </>
  )
}
