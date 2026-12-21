import { createContext, useContext } from 'react'
import type { ChatSessions } from './chatSessions'

/** The page's chats, held above both shells so a switch to the dashboard keeps them. */
export const ChatStoreContext = createContext<ChatSessions | null>(null)

/** `null` outside `ChatProvider`, where there are no chats to keep. */
export const useChatStore = () => useContext(ChatStoreContext)
