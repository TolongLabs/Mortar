import type { Persona } from '@/lib/persona'
import { salesAdminSteps } from './steps/sales-admin'
import { loanAdminSteps } from './steps/loan-admin'
import { legalAdminSteps } from './steps/legal-admin'
import { managerSteps } from './steps/manager'
import type { TourStep } from './steps/shared'

export type { TourStep }

export const TOUR_STEPS: Record<Persona, TourStep[]> = {
  'sales-admin': salesAdminSteps,
  'loan-admin': loanAdminSteps,
  'legal-admin': legalAdminSteps,
  manager: managerSteps
}
