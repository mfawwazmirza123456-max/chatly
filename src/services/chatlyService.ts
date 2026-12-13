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

// In-memory session token and active profile (never store tokens in localStorage/sessionStorage)
let inMemoryToken: string | null = null;
let activeProfileRef: UserProfile | null = null;
let profileSyncListener: ((profile: UserProfile) => void) | null = null;
let sessionRecoveryPromise: Promise<boolean> | null = null;

// Non-secret offline/fallback workspace & profile preference keys (contain no tokens or credentials)
const LOCAL_WORKSPACE_KEY = 'chatly_local_workspace_v1';
const PROFILE_PREFS_KEY = 'chatly_profile_prefs_v1';

interface ProfilePrefs {
  displayName: string;
  about: string;
  photoURL: string;
}

interface LocalWorkspaceState {
  profile: UserProfile;
  chats: ChatRoom[];
  chatMetas: Record<string, ChatMeta>;
  messages: Record<string, ChatMessage[]>;
  statuses: UserStatus[];
}

class ApiTransportError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiTransportError';
    this.status = status;
  }
}

class ApiHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
  }
}

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function setProfileSyncListener(listener: ((profile: UserProfile) => void) | null): void {
  profileSyncListener = listener;
}

export function isLocalProfile(uid?: string | null): boolean {
  return Boolean(uid && uid.startsWith('local_'));
}

export function normalizeContactCode(input: string): string {
  const embedded = input.toUpperCase().match(/CHLY[-\s_]?([A-Z0-9]{4})[-\s_]?([A-Z0-9]{2})/);
  if (embedded) {
    return `CHLY-${embedded[1]}-${embedded[2]}`;
  }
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

function saveProfilePrefs(profile: { displayName: string; about: string; photoURL: string }): void {
  try {
    const prefs: ProfilePrefs = {
      displayName: profile.displayName,
      about: profile.about,
      photoURL: profile.photoURL,
    };
    localStorage.setItem(PROFILE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

function loadProfilePrefs(): ProfilePrefs | null {
  try {
    const raw = localStorage.getItem(PROFILE_PREFS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ProfilePrefs>;
    if (!parsed.displayName || typeof parsed.displayName !== 'string') return null;
    return {
      displayName: parsed.displayName,
      about: typeof parsed.about === 'string' ? parsed.about : '',
      photoURL: typeof parsed.photoURL === 'string' && isSafeImageUrl(parsed.photoURL) ? parsed.photoURL : '',
    };
  } catch {
    return null;
  }
}

function clearProfilePrefs(): void {
  try {
    localStorage.removeItem(PROFILE_PREFS_KEY);
  } catch {
    // Ignore storage errors
  }
}

function generateLocalContactCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = new Uint8Array(6);
  crypto.getRandomValues(arr);
  const pick = Array.from(arr, (b) => chars[b % chars.length]).join('');
  return `CHLY-${pick.slice(0, 4)}-${pick.slice(4, 6)}`;
}

function generateLocalId(prefix: string): string {
  const arr = new Uint8Array(4);
  crypto.getRandomValues(arr);
  const hex = Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${Date.now()}_${hex}`;
}

function loadLocalWorkspace(): LocalWorkspaceState | null {
  try {
    const raw = localStorage.getItem(LOCAL_WORKSPACE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalWorkspaceState;
    if (!parsed?.profile?.uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveLocalWorkspace(state: LocalWorkspaceState): void {
  try {
    localStorage.setItem(LOCAL_WORKSPACE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function clearLocalWorkspace(): void {
  try {
    localStorage.removeItem(LOCAL_WORKSPACE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function createLocalWorkspace(input: {
  displayName: string;
  about?: string;
  photoURL?: string;
}): LocalWorkspaceState {
  const now = Date.now();
  const uid = generateLocalId('local');
  const contactCode = generateLocalContactCode();
  const safeName = input.displayName.trim().slice(0, CHATLY_LIMITS.NAME_MAX) || 'Chatly User';
  const safeAbout =
    input.about?.trim().slice(0, CHATLY_LIMITS.ABOUT_MAX) ||
    'Hey there! Add me on Chatly with my Contact Code.';
  const rawPhoto = input.photoURL?.trim().slice(0, CHATLY_LIMITS.IMAGE_URL_MAX) || '';
  const safePhoto = rawPhoto && isSafeImageUrl(rawPhoto) ? rawPhoto : '';

  const profile: UserProfile = {
    uid,
    displayName: safeName,
    email: '',
    photoURL: safePhoto,
    about: safeAbout,
    contactCode,
    createdAt: now,
    updatedAt: now,
  };

  const selfChatId = `${uid}_${uid}`;
  const welcomeMsg: ChatMessage = {
    id: generateLocalId('msg'),
    chatId: selfChatId,
    senderId: uid,
    senderName: safeName,
    type: 'system',
    text: `Welcome to Chatly! Your personal Contact Code is ${contactCode}. Use this thread for Saved Notes, or add friends by entering their Contact Code.`,
    codeLanguage: '',
    imageUrl: '',
    sharedContactCode: contactCode,
    sharedContactName: safeName,
    voiceDurationSec: 0,
    replyToId: '',
    replyToText: '',
    replyToSender: '',
    reactions: [],
    isStarred: false,
    deletedForAll: false,
    createdAt: now,
    updatedAt: now,
  };

  const selfChat: ChatRoom = {
    id: selfChatId,
    type: 'direct',
    title: `${safeName} (You)`.slice(0, CHATLY_LIMITS.TITLE_MAX),
    photoURL: safePhoto,
    participantIds: [uid],
    createdBy: uid,
    lastMessageText: `Your Chatly Contact Code is ${contactCode}.`,
    lastMessageType: 'system',
    lastMessageSenderId: uid,
    lastMessageAt: now,
    createdAt: now,
    updatedAt: now,
  };

  const state: LocalWorkspaceState = {
    profile,
    chats: [selfChat],
    chatMetas: {},
    messages: { [selfChatId]: [welcomeMsg] },
    statuses: [],
  };
  saveLocalWorkspace(state);
  saveProfilePrefs(profile);
  activeProfileRef = profile;
  return state;
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status === 502 || status === 503 || status === 504;
}

function isBackendUnavailableStatus(status: number): boolean {
  return (
    status === 0 ||
    status === 404 ||
    status === 405 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function ensureServerSession(): Promise<boolean> {
  if (sessionRecoveryPromise) {
    return sessionRecoveryPromise;
  }

  sessionRecoveryPromise = (async () => {
    const source = activeProfileRef || loadLocalWorkspace()?.profile || loadProfilePrefs();
    if (!source?.displayName) return false;

    try {
      const headers = new Headers({
        'X-Requested-With': 'ChatlySPA',
        'Content-Type': 'application/json',
      });
      if (inMemoryToken) {
        headers.set('Authorization', `Bearer ${inMemoryToken}`);
      }
      const res = await fetch('/api/auth/instant', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          displayName: source.displayName,
          about: source.about || 'Hey there! Add me on Chatly with my Contact Code.',
          photoURL: source.photoURL || '',
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        return false;
      }
      const data = (await res.json()) as { user?: UserProfile; token?: string };
      if (!data.user || !data.token) {
        return false;
      }
      inMemoryToken = data.token;
      activeProfileRef = data.user;
      clearLocalWorkspace();
      saveProfilePrefs(data.user);
      profileSyncListener?.(data.user);
      return true;
    } catch {
      return false;
    }
  })().finally(() => {
    sessionRecoveryPromise = null;
  });

  return sessionRecoveryPromise;
}

async function ensureServerSessionIfLocal(): Promise<void> {
  if (isLocalProfile(activeProfileRef?.uid) || !inMemoryToken) {
    await ensureServerSession();
  }
}

async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  options: { allowAuthRecovery?: boolean } = {}
): Promise<T> {
  const allowAuthRecovery = options.allowAuthRecovery ?? !path.startsWith('/api/auth/');
  const maxAttempts = 3;
  let lastError: Error | null = null;
  let didRecoverAuth = false;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const headers = new Headers(init.headers);
    headers.set('X-Requested-With', 'ChatlySPA');
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (inMemoryToken) {
      headers.set('Authorization', `Bearer ${inMemoryToken}`);
    }

    try {
      const res = await fetch(path, {
        ...init,
        headers,
        credentials: 'include',
      });

      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');

      if (!res.ok) {
        let serverError = '';
        if (isJson) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          serverError = typeof errBody.error === 'string' ? errBody.error : '';
        }

        if (res.status === 401 && allowAuthRecovery && !didRecoverAuth) {
          didRecoverAuth = true;
          const recovered = await ensureServerSession();
          if (recovered) {
            continue;
          }
        }

        if (isRetryableStatus(res.status) && attempt < maxAttempts - 1) {
          await sleep(350 * (attempt + 1));
          continue;
        }

        if (res.status === 404 && isJson) {
          throw new ApiHttpError(404, serverError || 'Not found.');
        }

        if (!isJson || isBackendUnavailableStatus(res.status)) {
          throw new ApiTransportError(
            res.status,
            serverError || 'Unable to reach the Chatly server right now.'
          );
        }

        throw new ApiHttpError(res.status, serverError || 'Please check your input and try again.');
      }

      if (!isJson) {
        if (attempt < maxAttempts - 1) {
          await sleep(350 * (attempt + 1));
          continue;
        }
        throw new ApiTransportError(res.status, 'Received an unexpected response from the server.');
      }

      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof ApiTransportError || err instanceof ApiHttpError) {
        lastError = err;
        break;
      }
      if (err instanceof TypeError) {
        lastError = new ApiTransportError(0, 'Unable to connect to the Chatly server.');
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          break;
        }
        if (attempt < maxAttempts - 1) {
          await sleep(350 * (attempt + 1));
          continue;
        }
        break;
      }
      throw err;
    }
  }

  throw lastError || new ApiTransportError(0, 'Unable to reach the Chatly server.');
}

export async function getCurrentSession(): Promise<UserProfile | null> {
  try {
    const data = await apiRequest<{ user: UserProfile | null; token?: string }>('/api/auth/me');
    if (data.user) {
      if (data.token) {
        inMemoryToken = data.token;
      }
      activeProfileRef = data.user;
      saveProfilePrefs(data.user);
      clearLocalWorkspace();
      return data.user;
    }

    const fallbackSource = loadLocalWorkspace()?.profile || loadProfilePrefs();
    if (fallbackSource) {
      try {
        const synced = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/instant', {
          method: 'POST',
          body: JSON.stringify({
            displayName: fallbackSource.displayName,
            about: fallbackSource.about,
            photoURL: fallbackSource.photoURL,
          }),
        });
        inMemoryToken = synced.token;
        activeProfileRef = synced.user;
        saveProfilePrefs(synced.user);
        clearLocalWorkspace();
        return synced.user;
      } catch {
        const local = loadLocalWorkspace();
        if (local) {
          activeProfileRef = local.profile;
          return local.profile;
        }
      }
    }

    return null;
  } catch {
    const local = loadLocalWorkspace();
    if (local) {
      activeProfileRef = local.profile;
      return local.profile;
    }
    return null;
  }
}

export async function createProfileAccount(input: {
  displayName: string;
  about?: string;
  photoURL?: string;
}): Promise<UserProfile> {
  try {
    const data = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/instant', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    inMemoryToken = data.token;
    activeProfileRef = data.user;
    saveProfilePrefs(data.user);
    clearLocalWorkspace();
    return data.user;
  } catch (err) {
    if (err instanceof ApiTransportError) {
      const localState = createLocalWorkspace(input);
      return localState.profile;
    }
    throw err;
  }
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
  activeProfileRef = data.user;
  saveProfilePrefs(data.user);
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
  activeProfileRef = data.user;
  saveProfilePrefs(data.user);
  return data.user;
}

export async function logoutChatlyAccount(): Promise<void> {
  clearLocalWorkspace();
  clearProfilePrefs();
  activeProfileRef = null;
  await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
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
  onEvent: (event: ChatlyEventName, payload: Record<string, unknown>) => void,
  uid?: string
): () => void {
  if (isLocalProfile(uid)) {
    return () => {};
  }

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
        if (res.status === 401) {
          await ensureServerSession();
          throw new Error('SSE session refreshed');
        }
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
      await sleep(3000);
    }
  };

  void connect();

  return () => {
    stopped = true;
    controller.abort();
  };
}

export async function updateUserProfile(
  profile: UserProfile,
  updates: { displayName: string; about: string; photoURL?: string }
): Promise<UserProfile> {
  if (isLocalProfile(profile.uid)) {
    const recovered = await ensureServerSession();
    if (!recovered) {
      const local = loadLocalWorkspace();
      const nextPhoto = updates.photoURL?.trim() || '';
      const updated: UserProfile = {
        ...profile,
        displayName: updates.displayName.trim() || profile.displayName,
        about: updates.about.trim(),
        photoURL: nextPhoto && isSafeImageUrl(nextPhoto) ? nextPhoto : '',
        updatedAt: Date.now(),
      };
      if (local) {
        local.profile = updated;
        saveLocalWorkspace(local);
      }
      saveProfilePrefs(updated);
      activeProfileRef = updated;
      return updated;
    }
  }

  const data = await apiRequest<{ user: UserProfile }>('/api/profile', {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
  activeProfileRef = data.user;
  saveProfilePrefs(data.user);
  return data.user;
}

export async function regenerateUserContactCode(profile: UserProfile): Promise<string> {
  if (isLocalProfile(profile.uid)) {
    const recovered = await ensureServerSession();
    if (!recovered) {
      const nextCode = generateLocalContactCode();
      const local = loadLocalWorkspace();
      if (local) {
        local.profile.contactCode = nextCode;
        local.profile.updatedAt = Date.now();
        saveLocalWorkspace(local);
      }
      return nextCode;
    }
  }

  const data = await apiRequest<{ contactCode: string }>('/api/profile/regenerate-code', {
    method: 'POST',
  });
  if (activeProfileRef) {
    activeProfileRef = { ...activeProfileRef, contactCode: data.contactCode };
  }
  return data.contactCode;
}

export async function lookupContactByCode(rawCode: string): Promise<ContactCodeEntry | null> {
  const code = normalizeContactCode(rawCode);
  if (!isValidContactCodeFormat(code)) {
    return null;
  }

  await ensureServerSessionIfLocal();

  try {
    const data = await apiRequest<{ entry: ContactCodeEntry }>(
      `/api/contact-codes/${encodeURIComponent(code)}`
    );
    return data.entry;
  } catch (err) {
    if (err instanceof ApiHttpError && err.status === 404) {
      return null;
    }
    throw new Error(
      'Unable to reach the Chatly server to verify this Contact Code. Please try again.'
    );
  }
}

export async function fetchSavedContacts(myUid?: string): Promise<SavedContact[]> {
  if (isLocalProfile(myUid)) {
    return [];
  }
  const data = await apiRequest<{ contacts: SavedContact[] }>('/api/contacts');
  return data.contacts;
}

export async function addContactAndStartChat(
  _myProfile: UserProfile,
  entry: ContactCodeEntry,
  customNickname?: string
): Promise<string> {
  await ensureServerSessionIfLocal();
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
  await ensureServerSessionIfLocal();
  await apiRequest(`/api/contacts/${encodeURIComponent(contactUid)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function deleteSavedContact(_myUid: string, contactUid: string): Promise<void> {
  await ensureServerSessionIfLocal();
  await apiRequest(`/api/contacts/${encodeURIComponent(contactUid)}`, {
    method: 'DELETE',
  });
}

export async function fetchChats(myUid?: string): Promise<{
  chats: ChatRoom[];
  chatMetas: Record<string, ChatMeta>;
}> {
  if (isLocalProfile(myUid)) {
    const local = loadLocalWorkspace();
    return {
      chats: local?.chats || [],
      chatMetas: local?.chatMetas || {},
    };
  }
  return apiRequest('/api/chats');
}

export async function ensureDirectChat(
  myProfile: UserProfile,
  peer: { uid: string; displayName: string; photoURL: string; contactCode: string }
): Promise<string> {
  if (isLocalProfile(myProfile.uid) && peer.uid === myProfile.uid) {
    return `${myProfile.uid}_${myProfile.uid}`;
  }
  await ensureServerSessionIfLocal();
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
  await ensureServerSessionIfLocal();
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
  myUid: string,
  chatId: string,
  patch: { isPinned?: boolean; isMuted?: boolean; isArchived?: boolean; markRead?: boolean }
): Promise<void> {
  if (isLocalProfile(myUid)) {
    const local = loadLocalWorkspace();
    if (!local) return;
    const now = Date.now();
    const prev = local.chatMetas[chatId] || {
      chatId,
      isPinned: false,
      isMuted: false,
      isArchived: false,
      lastReadAt: now,
      updatedAt: now,
    };
    local.chatMetas[chatId] = {
      ...prev,
      ...(typeof patch.isPinned === 'boolean' ? { isPinned: patch.isPinned } : {}),
      ...(typeof patch.isMuted === 'boolean' ? { isMuted: patch.isMuted } : {}),
      ...(typeof patch.isArchived === 'boolean' ? { isArchived: patch.isArchived } : {}),
      ...(patch.markRead ? { lastReadAt: now } : {}),
      updatedAt: now,
    };
    saveLocalWorkspace(local);
    return;
  }

  await apiRequest(`/api/chats/${encodeURIComponent(chatId)}/meta`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function fetchChatDetail(
  chatId: string,
  myUid?: string
): Promise<{
  messages: ChatMessage[];
  members: ChatMember[];
  typing: TypingStatus[];
  activeCall: CallLog | null;
}> {
  if (isLocalProfile(myUid)) {
    const local = loadLocalWorkspace();
    const profile = local?.profile;
    return {
      messages: local?.messages[chatId] || [],
      members: profile
        ? [
            {
              uid: profile.uid,
              role: 'admin',
              displayName: profile.displayName,
              photoURL: profile.photoURL,
              contactCode: profile.contactCode,
              joinedAt: profile.createdAt,
            },
          ]
        : [],
      typing: [],
      activeCall: null,
    };
  }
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
  sender: UserProfile,
  input: SendMessageInput
): Promise<ChatMessage> {
  if (isLocalProfile(sender.uid)) {
    const local = loadLocalWorkspace();
    const now = Date.now();
    const safeImg = input.imageUrl && isSafeImageUrl(input.imageUrl) ? input.imageUrl : '';
    const msg: ChatMessage = {
      id: generateLocalId('msg'),
      chatId,
      senderId: sender.uid,
      senderName: sender.displayName,
      type: input.type,
      text: input.text,
      codeLanguage: input.codeLanguage || '',
      imageUrl: safeImg,
      sharedContactCode: input.sharedContactCode || '',
      sharedContactName: input.sharedContactName || '',
      voiceDurationSec: input.voiceDurationSec || 0,
      replyToId: input.replyTo?.id || '',
      replyToText: input.replyTo?.text || '',
      replyToSender: input.replyTo?.senderName || '',
      reactions: [],
      isStarred: false,
      deletedForAll: false,
      createdAt: now,
      updatedAt: now,
    };
    if (local) {
      if (!local.messages[chatId]) local.messages[chatId] = [];
      local.messages[chatId].push(msg);
      const chat = local.chats.find((c) => c.id === chatId);
      if (chat) {
        chat.lastMessageText = input.text || 'Message';
        chat.lastMessageType = input.type;
        chat.lastMessageSenderId = sender.uid;
        chat.lastMessageAt = now;
        chat.updatedAt = now;
      }
      saveLocalWorkspace(local);
    }
    return msg;
  }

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
  uid: string
): Promise<void> {
  if (message.deletedForAll) return;
  if (isLocalProfile(uid)) {
    const local = loadLocalWorkspace();
    const target = local?.messages[chatId]?.find((m) => m.id === message.id);
    if (local && target) {
      const entry = `${uid}:${emoji}`;
      const filtered = target.reactions.filter((r) => !r.startsWith(`${uid}:`));
      target.reactions = target.reactions.includes(entry)
        ? filtered
        : [...filtered, entry].slice(0, CHATLY_LIMITS.REACTIONS_MAX);
      target.updatedAt = Date.now();
      saveLocalWorkspace(local);
    }
    return;
  }

  await apiRequest(
    `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(message.id)}/react`,
    {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    }
  );
}

export async function toggleMessageStar(
  chatId: string,
  message: ChatMessage,
  uid?: string
): Promise<void> {
  if (message.deletedForAll) return;
  if (isLocalProfile(uid)) {
    const local = loadLocalWorkspace();
    const target = local?.messages[chatId]?.find((m) => m.id === message.id);
    if (local && target) {
      target.isStarred = !target.isStarred;
      target.updatedAt = Date.now();
      saveLocalWorkspace(local);
    }
    return;
  }

  await apiRequest(
    `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(message.id)}/star`,
    {
      method: 'POST',
    }
  );
}

export async function deleteMessageForEveryone(
  chatId: string,
  message: ChatMessage,
  uid?: string
): Promise<void> {
  if (message.deletedForAll) return;
  if (isLocalProfile(uid)) {
    const local = loadLocalWorkspace();
    const target = local?.messages[chatId]?.find((m) => m.id === message.id);
    if (local && target) {
      target.deletedForAll = true;
      target.text = 'This message was deleted';
      target.imageUrl = '';
      target.updatedAt = Date.now();
      saveLocalWorkspace(local);
    }
    return;
  }

  await apiRequest(
    `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(message.id)}/delete`,
    {
      method: 'POST',
    }
  );
}

export async function updateTypingIndicator(
  chatId: string,
  profile: UserProfile,
  isTyping: boolean
): Promise<void> {
  if (isLocalProfile(profile.uid)) return;
  await apiRequest(`/api/chats/${encodeURIComponent(chatId)}/typing`, {
    method: 'POST',
    body: JSON.stringify({ isTyping }),
  });
}

export async function postUserStatus(
  profile: UserProfile,
  text: string,
  bgColor: string
): Promise<UserStatus> {
  if (isLocalProfile(profile.uid)) {
    const local = loadLocalWorkspace();
    const st: UserStatus = {
      id: generateLocalId('st'),
      authorId: profile.uid,
      authorName: profile.displayName,
      authorCode: profile.contactCode,
      text,
      bgColor,
      createdAt: Date.now(),
    };
    if (local) {
      local.statuses.unshift(st);
      saveLocalWorkspace(local);
    }
    return st;
  }

  const data = await apiRequest<{ status: UserStatus }>('/api/statuses', {
    method: 'POST',
    body: JSON.stringify({ text, bgColor }),
  });
  return data.status;
}

export async function deleteUserStatus(uid: string, statusId: string): Promise<void> {
  if (isLocalProfile(uid)) {
    const local = loadLocalWorkspace();
    if (local) {
      local.statuses = local.statuses.filter((s) => s.id !== statusId);
      saveLocalWorkspace(local);
    }
    return;
  }

  await apiRequest(`/api/statuses/${encodeURIComponent(statusId)}`, {
    method: 'DELETE',
  });
}

export async function fetchContactsStatuses(
  myUid?: string,
  _contacts?: SavedContact[]
): Promise<UserStatus[]> {
  if (isLocalProfile(myUid)) {
    return loadLocalWorkspace()?.statuses || [];
  }
  const data = await apiRequest<{ statuses: UserStatus[] }>('/api/statuses');
  return data.statuses;
}

export async function createCallRecord(
  chatId: string,
  _caller: UserProfile,
  calleeName: string,
  callType: 'audio' | 'video'
): Promise<CallLog> {
  await ensureServerSessionIfLocal();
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
  await ensureServerSessionIfLocal();
  const data = await apiRequest<{ call: CallLog }>(
    `/api/chats/${encodeURIComponent(chatId)}/calls/${encodeURIComponent(callId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status, durationSec }),
    }
  );
  return data.call;
}
