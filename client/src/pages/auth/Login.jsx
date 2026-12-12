import { lazy, Suspense } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'react-router'
import AuthLayout from '../../components/layout/AuthLayout.jsx'
import IntroVideo from '../../components/domain/IntroVideo.jsx'
import Field from '../../components/ui/Field.jsx'
import { button, card } from '../../components/ui/button.js'
import { useAuth } from '../../lib/auth/context.js'
import { MOCKS_ON } from '../../lib/env.js'
import { loginSchema } from '../../lib/validation/auth.js'

// Development only, so production builds never contain the sample accounts.
const DemoAccounts = import.meta.env.DEV ? lazy(() => import('./DemoAccounts.jsx')) : null

export default function Login() {
  const { login } = useAuth()
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  // POST /auth/login. On success, SignedOutOnly (components/layout/guards.jsx) moves on to the user's area.
  const onSubmit = async (values) => {
    try {
      await login(values)
    } catch (error) {
      setError('root', { message: error.message })
    }
  }

  return (
    <AuthLayout nav={<Link to="/register" className={button.ghost}>Create account</Link>}>
      <main className="relative flex min-h-svh flex-col items-center justify-center gap-6 px-6 pt-22 pb-12 sm:gap-10">
        <IntroVideo />
        <div className="flex w-full max-w-100 flex-col gap-4" data-keepout>
          <form noValidate onSubmit={handleSubmit(onSubmit)} className={card}>
            <h1 className="mb-6 text-[22px] font-semibold">Sign in</h1>
            <Field label="Email" type="email" autoComplete="email" placeholder="name@example.com"
                   error={errors.email?.message} {...register('email')} />
            <Field label="Password" type="password" autoComplete="current-password"
                   error={errors.password?.message} {...register('password')} />
            {errors.root && <p role="alert" className="mb-3 text-sm text-danger">{errors.root.message}</p>}
            <button type="submit" disabled={isSubmitting} className={`${button.primary} mt-2 w-full`}>
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </button>
            <p className="mt-5 text-center text-sm text-muted">
              New to TechSync? <Link to="/register" className="font-semibold text-ink underline">Create an account</Link>
            </p>
          </form>
          {DemoAccounts && MOCKS_ON && <Suspense fallback={null}><DemoAccounts /></Suspense>}
        </div>
      </main>
    </AuthLayout>
  )
}
