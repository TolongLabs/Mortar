import {
  DEFAULT_SEED,
  PLAYBOOKS,
  REFERENCE_DATE,
  STORIES,
  generate,
  searchPlaybooks,
  summarizeCases
} from '@mortar/core'
import type { CaseSummary, JevKind, JevService, Task } from '@mortar/core'
import { defaultPlaybookQuery } from './jobs'

const STALLED_NEXT_ACTION_LIMIT = 25

export interface PrecomputeStep {
  kind: JevKind
  subjectId: string
  label: string
  run: () => Promise<{ meta: { source: string; stale: boolean } }>
}

/**
 * Every Jev call the precomputed cache covers for the canonical demo dataset:
 * each fixture message (extract), each story booking (signals, next action,
 * default-query playbooks) and up to 25 stalled generated bookings (next action).
 */
export function precomputeSteps(jev: JevService): PrecomputeStep[] {
  const generated = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
  const caseData = {
    bookings: [...generated.bookings, ...STORIES.map((story) => story.booking)],
    applications: [...generated.applications, ...STORIES.flatMap((story) => story.applications)],
    events: [...generated.events, ...STORIES.flatMap((story) => story.events)],
    tasks: [] as Task[]
  }
  const summaries = new Map(summarizeCases(caseData, REFERENCE_DATE).map((summary) => [summary.bookingId, summary]))
  const summaryOf = (bookingId: string): CaseSummary => {
    const summary = summaries.get(bookingId)
    if (!summary) throw new Error(`no case summary for ${bookingId}`)
    return summary
  }

  const steps: PrecomputeStep[] = []
  for (const story of STORIES) {
    const summary = summaryOf(story.booking.id)
    for (const message of story.messages) {
      steps.push({
        kind: 'extract',
        subjectId: message.id,
        label: `extract ${message.id} (${story.booking.id})`,
        run: () => jev.extract({ message, summary })
      })
    }
  }
  for (const story of STORIES) {
    const bookingId = story.booking.id
    const summary = summaryOf(bookingId)
    const query = defaultPlaybookQuery(summary)
    steps.push(
      {
        kind: 'signals',
        subjectId: bookingId,
        label: `signals ${bookingId}`,
        run: () => jev.signals({ bookingId, messages: story.messages })
      },
      {
        kind: 'next_action',
        subjectId: bookingId,
        label: `next_action ${bookingId}`,
        run: () => jev.nextAction({ summary, recentMessages: story.messages.slice(-3) })
      },
      {
        kind: 'playbooks',
        subjectId: bookingId,
        label: `playbooks ${bookingId} "${query}"`,
        run: () => jev.rankPlaybooks({ summary, query, candidates: searchPlaybooks(PLAYBOOKS, query) })
      }
    )
  }
  const stalledGenerated = [...summaries.values()]
    .filter((summary) => summary.bookingId < 'BK-9000' && summary.stallReasons.length > 0)
    .slice(0, STALLED_NEXT_ACTION_LIMIT)
  for (const summary of stalledGenerated) {
    steps.push({
      kind: 'next_action',
      subjectId: summary.bookingId,
      label: `next_action ${summary.bookingId}`,
      run: () => jev.nextAction({ summary, recentMessages: [] })
    })
  }
  return steps
}
