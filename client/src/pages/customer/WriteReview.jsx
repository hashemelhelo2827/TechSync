import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate, useParams } from 'react-router'
import { Star } from 'lucide-react'
import BackLink from '../../components/ui/BackLink.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { fullName } from '../../lib/format.js'
import { useApi } from '../../lib/useApi.js'
import { reviewSchema } from '../../lib/validation/jobs.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Customer functionality 8 (report §2.2): rate and review the technician after a completed job. The review's
// one subject is the technician, with the request as its context (report §5 item 16). POST /reviews.

const WORDS = { 1: 'Poor', 2: 'Below what I expected', 3: 'Fine', 4: 'Good', 5: 'Excellent' }

export default function WriteReview() {
  const { id } = useParams()
  const { data, error, loading, reload } = useApi(`/requests/${id}`)
  if (error && !data) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink to={`/customer/requests/${id}`}>Request #{id}</BackLink>
        <LoadError error={error} onRetry={error.status === 404 ? undefined : reload} />
      </div>
    )
  }
  if (loading && !data) return <Loading label="Loading the job…" />
  return <ReviewForm request={data.request} />
}

function ReviewForm({ request: r }) {
  const navigate = useNavigate()
  const back = `/customer/requests/${r.service_request_id}`
  const { register, handleSubmit, control, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(reviewSchema),
    defaultValues: { rating: '', comment: '' },
  })
  const rating = Number(useWatch({ control, name: 'rating' }))

  if (r.status !== 'completed' || r.review) {
    return (
      <div className="flex flex-col gap-5">
        <BackLink to={back}>Request #{r.service_request_id}</BackLink>
        <section className={`${frame.clipboard} max-w-xl p-6 text-sm`}>
          <FrameArt kind="clipboard" />
          <p className="font-semibold">{r.review ? 'You already reviewed this job.' : 'You can review once the job is completed.'}</p>
          <Link to={back} replace className={`${button.secondary} mt-4`}>Back to the request</Link>
        </section>
      </div>
    )
  }

  const onSubmit = async (values) => {
    try {
      await api('/reviews', { method: 'POST', body: { ...values, technician_id: r.technician.user_id, service_request_id: r.service_request_id } })
      navigate(back, { replace: true, state: { notice: `Thanks. Your review of ${r.technician.first_name} is on their profile.` } })
    } catch (e) {
      setError(e.fields?.rating ? 'rating' : 'root', { message: e.fields?.rating ?? e.message })
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <BackLink to={back}>Request #{r.service_request_id}</BackLink>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className={`${frame.toolbox} max-w-xl p-6 sm:p-8`}>
        <FrameArt kind="toolbox" />
        <h2 className="text-xl font-semibold tracking-tight">How did {fullName(r.technician)} do?</h2>
        <p className="mt-1 text-sm text-muted">{r.service.name}, request #{r.service_request_id}. Your review appears on {r.technician.first_name}'s profile.</p>

        <fieldset className="mt-6" aria-describedby={errors.rating ? 'rating-error' : undefined}>
          <legend className="mb-2 text-[13px]">Rating</legend>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className="cursor-pointer rounded-md p-1 has-focus-visible:outline-2 has-focus-visible:outline-ink">
                <input type="radio" value={String(n)} className="sr-only" {...register('rating')} />
                <Star className={`size-8 ${n <= rating ? 'fill-current text-brass' : 'text-line'}`} aria-hidden="true" />
                <span className="sr-only">{n} out of 5, {WORDS[n]}</span>
              </label>
            ))}
            <span className="ml-2 text-sm text-muted" aria-hidden="true">{rating ? WORDS[rating] : ''}</span>
          </div>
          {errors.rating && <p id="rating-error" className="mt-1.5 text-xs text-danger">{errors.rating.message}</p>}
        </fieldset>

        <div className="mt-5">
          <label htmlFor="comment" className="mb-1.5 block text-[13px]">What should other customers know? (optional)</label>
          <textarea
            id="comment"
            rows={5}
            aria-invalid={errors.comment ? true : undefined}
            className="w-full rounded-md border border-line bg-transparent px-3 py-2.5 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            {...register('comment')}
          />
          {errors.comment && <p className="mt-1.5 text-xs text-danger">{errors.comment.message}</p>}
        </div>

        {errors.root && <p role="alert" className="mt-4 text-sm text-danger">{errors.root.message}</p>}
        <button type="submit" disabled={isSubmitting} className={`${button.accent} mt-5 rounded-full`}>{isSubmitting ? 'Sending…' : 'Post review'}</button>
      </form>
    </div>
  )
}
