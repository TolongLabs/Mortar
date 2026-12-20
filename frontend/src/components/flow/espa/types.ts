import type { EspaDetailKey } from '@mortar/core'

/** Mirrors `EspaItemView` from builder-d1's contract (api.ts owns the real one). */
export interface EspaItemView {
  key: EspaDetailKey
  label: string
  value: string | null
  state: 'ticked' | 'todo' | 'not_found' | 'requested'
  by: 'mortar' | 'person' | null
  documentId: string | null
  documentName: string | null
  requestable: boolean
  undoable: boolean
  wanted: string | null
}

export interface EspaDetailsView {
  items: EspaItemView[]
  approved: boolean
  canType: boolean
  todoMessage: string | null
}
