import type { DiagramForm } from './diagram'

const DIAGRAMS: [RegExp, DiagramForm][] = [
  [/\bswim ?lanes?\b/i, 'lanes'],
  [/\bflow ?charts?\b|\bflow diagrams?\b/i, 'flow'],
  [/\btime ?lines?\b/i, 'timeline'],
  [/\bmind ?maps?\b/i, 'map'],
  [/\b(?:2|two)[ -]?(?:x|\u00d7|by)[ -]?(?:2|two)\b|\bmatrix\b/i, 'matrix']
]
const DOCUMENT =
  /\b(?:write|draft|prepare|make|create|give|shorten|extend|rewrite|redo|change|edit)\b.{0,40}\b(?:memo|handover note|report|checklist|agenda|minutes|procedure)\b/i
const UNWANTED = /\b(?:no|not|without|instead of)\b|n['\u2019]t\b/i

/**
 * A line for the model when the question names the shape it wants. In a thread whose earlier answer gave the same thing
 * in words, a model repeats that and calls nothing, whatever its instructions say. Empty when none is named.
 */
export function shapeAsked(question: string): string {
  if (UNWANTED.test(question)) return ''
  const form = DIAGRAMS.find(([named]) => named.test(question))?.[1]
  const tool = form ? `show_diagram with the form ${form}` : DOCUMENT.test(question) ? 'show_document' : ''
  return tool
    ? `This question names the shape it wants. Look up what it needs now, then call ${tool}, even if an earlier answer in this chat gave it in words.`
    : ''
}
