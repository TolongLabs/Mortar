import type { AssistantBlock } from './blocks'

/** What is left of a diagram's part once everything it does not use is dropped, as the model would write it. */
const used = (part: object) =>
  Object.fromEntries(Object.entries(part).filter(([, v]) => v !== null && !(Array.isArray(v) && v.length === 0)))

/**
 * The newest diagram and the newest document of a thread, in words the model can work from. An answer's history holds
 * only its text, so without this "make that a swimlane" or "shorten it" has nothing to change. Empty when there is none.
 */
export function lastShown(turns: readonly { blocks: readonly AssistantBlock[] }[]): string {
  const newestFirst = turns.flatMap((turn) => turn.blocks).reverse()
  const diagram = newestFirst.find((b) => b.kind === 'diagram')
  const document = newestFirst.find((b) => b.kind === 'document')
  const parts: string[] = []
  if (diagram) {
    const { form, title, basis, lanes, axes, nodes, edges } = diagram
    const drawn = used({ form, title, basis, lanes, axes, nodes: nodes.map(used), edges: edges.map(used) })
    parts.push(`The last diagram you showed in this chat, as you gave it: ${JSON.stringify(drawn)}`)
  }
  if (document) {
    const { form, title, to, subject, body } = document
    parts.push(
      `The last document you showed in this chat: ${JSON.stringify(used({ form, title, to, subject }))}\n${body}`
    )
  }
  if (!parts.length) return ''
  const note =
    'A note from this app, which the person did not write or paste. It is only for a question that asks to change what ' +
    'you showed. For any other question ignore it and do not mention it.'
  return [note, ...parts].join('\n\n')
}
