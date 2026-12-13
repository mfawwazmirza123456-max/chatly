import {
  CHATLY_LIMITS,
  type CallLog,
  type ChatMember,
  type ChatMessage,
  type ChatMeta,
  type ChatRoom,
  type ContactCodeEntry,
  type MessageType,
  type SavedContact,
  type TypingStatus,
  type UserProfile,
  type UserStatus,
} from '../types/chatly';

// In-memory session token (never persisted in localStorage/sessionStorage)
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function normalizeContactCode(input: string): string {
  const cleaned = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.startsWith('CHLY') && cleaned.length === 10) {
    return `CHLY-${cleaned.slice(4, 8)}-${cleaned.slice(8, 10)}`;
  }
  if (cleaned.length === 6) {
    return `CHLY-${cleaned.slice(0, 4)}-${cleaned.slice(4, 6)}`;
  }
  return input.trim().toUpperCase();
}

export function isValidContactCodeFormat(code: string): boolean {
  return CHATLY_LIMITS.CONTACT_CODE_REGEX.test(code);
}

export function isSafeImageUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'ChatlySPA');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function getCurrentSession(): Promise<UserProfile | null> {
  const data = await apiRequest<{ user: UserProfile | null; token?: string }>('/api/auth/me');
  if (data.token) {
    inMemoryToken = data.token;
  }
  return data.user;
}

export async function createProfileAccount(input: {
  displayName: string;
  about?: string;
  photoURL?: string;
}): Promise<UserProfile> {
  const data = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/instant', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  inMemoryToken = data.token;
  return data.user;
}

export async function registerChatlyAccount(input: {
  displayName: string;
  email: string;
  password: string;
}): Promise<UserProfile> {
  const data = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  inMemoryToken = data.token;
  return data.user;
}

export async function loginChatlyAccount(input: {
  email: string;
  password: string;
}): Promise<UserProfile> {
  const data = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  inMemoryToken = data.token;
  return data.user;
}

export async function logoutChatlyAccount(): Promise<void> {
  await apiRequest('/api/auth/logout', { method: 'POST' });
  inMemoryToken = null;
}

export type ChatlyEventName =
  | 'connected'
  | 'chat:updated'
  | 'message:created'
  | 'message:updated'
  | 'typing:updated'
  | 'call:updated'
  | 'status:updated';

export function subscribeToChatlyEvents(
  onEvent: (event: ChatlyEventName, payload: Record<string, unknown>) => void
): () => void {
  const controller = new AbortController();
  let stopped = false;

  const connect = async () => {
    while (!stopped) {
      try {
        const headers = new Headers({ 'X-Requested-With': 'ChatlySPA' });
        if (inMemoryToken) {
          headers.set('Authorization', `Bearer ${inMemoryToken}`);
        }
        const res = await fetch('/api/events', {
          headers,
          credentials: 'include',
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          throw new Error(`SSE status ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let currentEvent: string = 'message';
        let currentData: string[] = [];

        while (!stopped) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            if (line === '') {
              if (currentData.length > 0) {
                try {
                  const parsed = JSON.parse(currentData.join('\n')) as Record<string, unknown>;
                  onEvent(currentEvent as ChatlyEventName, parsed);
                } catch {
                  // Ignore malformed event payloads
                }
              }
              currentEvent = 'message';
              currentData = [];
            } else if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              currentData.push(line.slice(5).trim());
            }
          }
        }
      } catch {
        if (stopped) break;
      }
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
  };

  void connect();

  return () => {
    stopped = true;
    controller.abort();
  };
}

export async function updateUserProfile(
  _profile: UserProfile,
  updates: { displayName: string; about: string; photoURL?: string }
): Promise<UserProfile> {
  const data = await apiRequest<{ user: UserProfile }>('/api/profile', {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
  return data.user;
}

export async function regenerateUserContactCode(_profile: UserProfile): Promise<string> {
  const data = await apiRequest<{ contactCode: string }>('/api/profile/regenerate-code', {
    method: 'POST',
  });
  return data.contactCode;
}

export async function lookupContactByCode(rawCode: string): Promise<ContactCodeEntry | null> {
  const code = normalizeContactCode(rawCode);
  if (!isValidContactCodeFormat(code)) {
    return null;
  }
  try {
    const data = await apiRequest<{ entry: ContactCodeEntry }>(
      `/api/contact-codes/${encodeURIComponent(code)}`
    );
    return data.entry;
  } catch {
    return null;
  }
}

export async function fetchSavedContacts(): Promise<SavedContact[]> {
  const data = await apiRequest<{ contacts: SavedContact[] }>('/api/contacts');
  return data.contacts;
}

export async function addContactAndStartChat(
  _myProfile: UserProfile,
  entry: ContactCodeEntry,
  customNickname?: string
): Promise<string> {
  const data = await apiRequest<{ contact: SavedContact; chatId: string }>('/api/contacts', {
    method: 'POST',
    body: JSON.stringify({
      contactCode: entry.contactCode,
      nickname: customNickname || entry.displayName,
    }),
  });
  return data.chatId;
}

export async function updateContactDetails(
  _myUid: string,
  contactUid: string,
  patch: Partial<Pick<SavedContact, 'nickname' | 'isPinned' | 'isMuted' | 'isBlocked'>>
): Promise<void> {
  await apiRequest(`/api/contacts/${encodeURIComponent(contactUid)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function deleteSavedContact(_myUid: string, contactUid: string): Promise<void> {
  await apiRequest(`/api/contacts/${encodeURIComponent(contactUid)}`, {
    method: 'DELETE',
  });
}

export async function fetchChats(): Promise<{
  chats: ChatRoom[];
  chatMetas: Record<string, ChatMeta>;
}> {
  return apiRequest('/api/chats');
}

export async function ensureDirectChat(
  _myProfile: UserProfile,
  peer: { uid: string; displayName: string; photoURL: string; contactCode: string }
): Promise<string> {
  const data = await apiRequest<{ chatId: string }>('/api/chats/direct', {
    method: 'POST',
    body: JSON.stringify({ peerUid: peer.uid }),
  });
  return data.chatId;
}

export async function createGroupChat(
  _myProfile: UserProfile,
  title: string,
  members: SavedContact[]
): Promise<string> {
  const data = await apiRequest<{ chatId: string }>('/api/chats/group', {
    method: 'POST',
    body: JSON.stringify({
      title,
      memberUids: members.map((m) => m.contactUid),
    }),
  });
  return data.chatId;
}

export async function upsertChatMeta(
  _myUid: string,
  chatId: string,
  patch: { isPinned?: boolean; isMuted?: boolean; isArchived?: boolean; markRead?: boolean }
): Promise<void> {
  await apiRequest(`/api/chats/${encodeURIComponent(chatId)}/meta`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function fetchChatDetail(chatId: string): Promise<{
  messages: ChatMessage[];
  members: ChatMember[];
  typing: TypingStatus[];
  activeCall: CallLog | null;
}> {
  return apiRequest(`/api/chats/${encodeURIComponent(chatId)}/detail`);
}

export interface SendMessageInput {
  type: MessageType;
  text: string;
  codeLanguage?: string;
  imageUrl?: string;
  sharedContactCode?: string;
  sharedContactName?: string;
  voiceDurationSec?: number;
  replyTo?: ChatMessage | null;
}

export async function sendChatMessage(
  chatId: string,
  _sender: UserProfile,
  input: SendMessageInput
): Promise<ChatMessage> {
  const data = await apiRequest<{ message: ChatMessage }>(
    `/api/chats/${encodeURIComponent(chatId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({
        type: input.type,
        text: input.text,
        codeLanguage: input.codeLanguage || '',
        imageUrl: input.imageUrl || '',
        sharedContactCode: input.sharedContactCode || '',
        sharedContactName: input.sharedContactName || '',
        voiceDurationSec: input.voiceDurationSec || 0,
        replyToId: input.replyTo?.id || '',
        replyToText: input.replyTo?.text || '',
        replyToSender: input.replyTo?.senderName || '',
      }),
    }
  );
  return data.message;
}

export async function toggleMessageReaction(
  chatId: string,
  message: ChatMessage,
  emoji: string,
  _uid: string
): Promise<void> {
  if (message.deletedForAll) return;
  await apiRequest(
    `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(message.id)}/react`,
    {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    }
  );
}

export async function toggleMessageStar(chatId: string, message: ChatMessage): Promise<void> {
  if (message.deletedForAll) return;
  await apiRequest(
    `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(message.id)}/star`,
    {
      method: 'POST',
    }
  );
}

export async function deleteMessageForEveryone(chatId: string, message: ChatMessage): Promise<void> {
  if (message.deletedForAll) return;
  await apiRequest(
    `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(message.id)}/delete`,
    {
      method: 'POST',
    }
  );
}

export async function updateTypingIndicator(
  chatId: string,
  _profile: UserProfile,
  isTyping: boolean
): Promise<void> {
  await apiRequest(`/api/chats/${encodeURIComponent(chatId)}/typing`, {
    method: 'POST',
    body: JSON.stringify({ isTyping }),
  });
}

export async function postUserStatus(
  _profile: UserProfile,
  text: string,
  bgColor: string
): Promise<UserStatus> {
  const data = await apiRequest<{ status: UserStatus }>('/api/statuses', {
    method: 'POST',
    body: JSON.stringify({ text, bgColor }),
  });
  return data.status;
}

export async function deleteUserStatus(_uid: string, statusId: string): Promise<void> {
  await apiRequest(`/api/statuses/${encodeURIComponent(statusId)}`, {
    method: 'DELETE',
  });
}

export async function fetchContactsStatuses(
  _myUid?: string,
  _contacts?: SavedContact[]
): Promise<UserStatus[]> {
  const data = await apiRequest<{ statuses: UserStatus[] }>('/api/statuses');
  return data.statuses;
}

export async function createCallRecord(
  chatId: string,
  _caller: UserProfile,
  calleeName: string,
  callType: 'audio' | 'video'
): Promise<CallLog> {
  const data = await apiRequest<{ call: CallLog }>(
    `/api/chats/${encodeURIComponent(chatId)}/calls`,
    {
      method: 'POST',
      body: JSON.stringify({ calleeName, callType }),
    }
  );
  return data.call;
}

export async function updateCallRecord(
  chatId: string,
  callId: string,
  status: 'connected' | 'ended' | 'missed',
  durationSec: number
): Promise<CallLog> {
  const data = await apiRequest<{ call: CallLog }>(
    `/api/chats/${encodeURIComponent(chatId)}/calls/${encodeURIComponent(callId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status, durationSec }),
    }
  );
  return data.call;
}
