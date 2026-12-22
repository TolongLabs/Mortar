import type { ReactNode } from 'react'
import { useChatSessions } from './chatSessions'
import { ChatStoreContext } from './chatStore'

export function ChatProvider({ children }: { children: ReactNode }) {
  return <ChatStoreContext.Provider value={useChatSessions({ saved: true })}>{children}</ChatStoreContext.Provider>
}
