export type MemoryArea = 'about' | 'preferences' | 'people' | 'routines' | 'projects' | 'corrections';
export type Memory = {
  id: string; area: MemoryArea; text: string;
  /** The owner's own words this came from. Code checks that they are really in that message. */
  quote: string; sourceMessageId: string;
  status: 'active' | 'superseded' | 'archived';
  importance: number; pinned: boolean; created: number; updated: number; lastUsed?: number; supersededBy?: string;
};
export type NewMemory = { area: MemoryArea; text: string; quote: string; sourceMessageId: string; importance?: number; pinned?: boolean; supersedes?: string };
export type SaveResult = { ok: true; id: string } | { ok: false; why: string };

/** Where a message's words came from. Only `owner` can ever become a memory or carry an instruction. */
export type MessageOrigin = 'owner' | 'assistant' | 'tool' | 'untrusted' | 'system';
export type StoredMessage = {
  id: string; conversationId: string; role: 'user' | 'assistant' | 'tool'; origin: MessageOrigin;
  text: string; runId?: string; ts: number; source?: 'typed' | 'voice' | 'screen' | 'schedule';
};
export type Conversation = { id: string; title: string; incognito: boolean; created: number; updated: number };
