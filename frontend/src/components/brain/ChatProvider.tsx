import type { ReactNode } from 'react'
import { useChatSessions } from './chatSessions'
import { ChatStoreContext } from './chatStore'

export function ChatProvider({ children, saved = true }: { children: ReactNode; saved?: boolean }) {
  return <ChatStoreContext.Provider value={useChatSessions({ saved })}>{children}</ChatStoreContext.Provider>
}
