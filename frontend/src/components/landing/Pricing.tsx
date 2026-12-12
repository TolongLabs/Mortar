import { Check } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

const FREE_FEATURES = [
  'The three desks: Chase, Bookings, Forecast',
  'Mortar AI proposals, each confirmed by a person',
  'The 30-day SPA forecast, with its accuracy check',
  'Demo data, resettable in one click'
]

const PRO_FEATURES = [
  'Real accounts and single sign-on',
  'Live spreadsheet intake and ERP integration',
  'Assumptions calibrated on company data',
  'WhatsApp and document-scan intake'
]

const plans = [
  {
    name: 'Prototype',
    price: 'Free',
    description: 'Everything in the demo, today.',
    features: FREE_FEATURES,
    action: 'Open Mortar',
    variant: 'primary'
  },
  {
    name: 'Pro',
    price: 'Not On Sale',
    description: 'What a production Mortar would add.',
    features: PRO_FEATURES,
    action: 'Try The Prototype',
    variant: 'secondary'
  }
] as const

export function Pricing() {
  return (
    <section aria-labelledby="pricing-title" className="py-16 lg:py-24">
      <div data-reveal className="mx-auto w-[min(100%_-_2*clamp(20px,4vw,48px),1240px)]">
        <h2 id="pricing-title">Pricing</h2>
        <p className="v2-lead mt-2 text-v2-text-secondary">Mortar is a prototype. This is what that means.</p>
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          {plans.map((plan) => (
            <article
              key={plan.name}
              className="flex flex-col items-start gap-6 rounded-v2-lg bg-v2-surface p-6 shadow-v2-card sm:p-8"
            >
              <div className="space-y-2">
                <h3 className="text-[17px] leading-6 font-medium tracking-[-0.01em]">{plan.name}</h3>
                <p className="text-[30px] leading-[34px] tracking-[-0.04em]">{plan.price}</p>
                <p className="v2-body text-v2-text-secondary">{plan.description}</p>
              </div>
              <ul className="v2-body w-full space-y-3 border-t border-v2-hairline pt-6">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-3">
                    <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-v2-text-secondary" />
                    {feature}
                  </li>
                ))}
              </ul>
              <Button asChild variant={plan.variant} size="lg" className="mt-auto">
                <Link to="/sign-in">{plan.action}</Link>
              </Button>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
