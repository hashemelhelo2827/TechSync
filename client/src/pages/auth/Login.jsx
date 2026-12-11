import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'react-router'
import AuthLayout from '../../components/layout/AuthLayout.jsx'
import IntroVideo from '../../components/domain/IntroVideo.jsx'
import Field from '../../components/ui/Field.jsx'
import { button, card } from '../../components/ui/button.js'
import { loginSchema } from '../../lib/validation/auth.js'

export default function Login() {
  const [notice, setNotice] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  // POST /auth/login is wired once the server and docs/api/CONTRACT.md exist (PLAN.md W4).
  const onSubmit = async () => {
    setNotice("Signing in isn't connected yet: the TechSync server is still being built.")
  }

  return (
    <AuthLayout nav={<Link to="/register" className={button.ghost}>Create account</Link>}>
      <main className="relative flex min-h-svh flex-col items-center justify-center gap-6 px-6 pt-22 pb-12 sm:gap-10">
        <IntroVideo />
        <form noValidate onSubmit={handleSubmit(onSubmit)} className={`w-full max-w-[400px] ${card}`} data-keepout>
          <h1 className="mb-6 text-[22px] font-semibold">Sign in</h1>
          <Field label="Email" type="email" autoComplete="email" placeholder="name@example.com"
                 error={errors.email?.message} {...register('email')} />
          <Field label="Password" type="password" autoComplete="current-password"
                 error={errors.password?.message} {...register('password')} />
          <button type="submit" disabled={isSubmitting} className={`${button.primary} mt-2 w-full`}>Sign in</button>
          {notice && <p role="status" className="mt-4 text-center text-sm text-muted">{notice}</p>}
          <p className="mt-5 text-center text-sm text-muted">
            New to TechSync? <Link to="/register" className="font-semibold text-ink underline">Create an account</Link>
          </p>
        </form>
      </main>
    </AuthLayout>
  )
}
