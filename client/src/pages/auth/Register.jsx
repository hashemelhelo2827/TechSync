import { Link } from 'react-router'
import { ChevronDown, LogIn } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import AuthLayout from '../../components/layout/AuthLayout.jsx'
import IntroVideo from '../../components/domain/IntroVideo.jsx'
import StoryScene from '../../components/domain/StoryScene.jsx'
import { button } from '../../components/ui/button.js'
import SignupForm from './SignupForm.jsx'

const PROBLEMS = [
  { scene: 'car', text: 'Vehicle always failing in the worst possible spot?' },
  { scene: 'ac', text: 'AC always broken in the scorching heat of summer?', flip: true },
  { scene: 'washer', text: "Can't wear your favourite shirt because of a broken washing machine?" },
]

// "What is TechSync?" story, then the two-step sign-up form at the very bottom.
export default function Register() {
  const reduce = useReducedMotion()
  return (
    <AuthLayout nav={<Link to="/login" className={button.ghost}><LogIn aria-hidden="true" />Sign in</Link>}>
      <main id="top" className="relative px-6">
        <section className="flex min-h-svh flex-col items-center justify-center gap-[clamp(28px,5vh,48px)] pt-18 text-center">
          <IntroVideo className="w-[min(760px,100%)]" />
          <h1 className="font-display text-[clamp(30px,4.6vw,60px)] leading-tight font-extrabold tracking-[0.01em]" data-keepout>
            What is TechSync?
          </h1>
          <a href="#problem-car" aria-label="Scroll to read more" className="inline-flex text-muted" data-keepout>
            <motion.span
              className="inline-flex"
              animate={reduce ? undefined : { y: [0, 7, 0] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            >
              <ChevronDown className="size-7" aria-hidden="true" />
            </motion.span>
          </a>
        </section>

        {PROBLEMS.map(({ scene, text, flip }) => (
          <section
            key={scene}
            id={`problem-${scene}`}
            className={`mx-auto flex max-w-[980px] flex-col items-center gap-8 py-14 text-center md:min-h-[62vh] md:flex-row md:gap-[clamp(32px,6vw,88px)] md:py-0 md:text-left ${
              flip ? 'md:flex-row-reverse md:text-right' : ''
            }`}
          >
            <StoryScene scene={scene} />
            <p className={`max-w-[21ch] text-[clamp(26px,3.3vw,40px)] leading-[1.22] font-[650] tracking-[-0.01em] ${flip ? 'md:ml-auto' : ''}`} data-keepout>
              {text}
            </p>
          </section>
        ))}

        <section className="mx-auto flex min-h-[70vh] max-w-[760px] flex-col items-center justify-center gap-7 text-center" data-keepout>
          <StoryScene scene="covered" />
          <h2 className="font-display text-[clamp(34px,5.4vw,68px)] leading-tight font-extrabold tracking-[0.01em]">We got you covered.</h2>
          <p className="max-w-[46ch] text-[clamp(17px,1.6vw,20px)] leading-relaxed text-muted">
            TechSync connects you with verified technicians and spare-parts companies. Post what's broken and the rest is on us.
          </p>
        </section>

        <section id="create" className="grid min-h-svh place-items-center pt-24 pb-18">
          <SignupForm />
        </section>
      </main>
    </AuthLayout>
  )
}
