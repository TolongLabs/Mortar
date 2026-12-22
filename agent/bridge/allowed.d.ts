export function createAllowed(file: string): () => { senders: Set<string>; groups: Set<string> }
