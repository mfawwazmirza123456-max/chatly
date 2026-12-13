import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CHATLY_LIMITS,
  type ChatMessage,
  type ContactCodeEntry,
  type MessageType,
  type SavedContact,
  type UserProfile,
  type UserStatus,
} from '../types/chatly';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRandomContactCode(): string {
  const pick = (len: number) =>
    Array.from({ length: len }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
  return `CHLY-${pick(4)}-${pick(2)}`;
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

export function getDirectChatId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}

function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.slice(0, CHATLY_LIMITS.ID_MAX);
}

function clampStr(val: string | null | undefined, max: number, fallback = ''): string {
  const s = (val ?? fallback).trim();
  return s.slice(0, max);
}

export async function ensureUserProfile(firebaseUser: User): Promise<UserProfile> {
  const userPath = `users/${firebaseUser.uid}`;
  const userRef = doc(db, 'users', firebaseUser.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (existingSnap.exists()) {
    const profile = existingSnap.data() as UserProfile;
    // Ensure public contactCode entry exists
    try {
      const codeRef = doc(db, 'contactCodes', profile.contactCode);
      const codeSnap = await getDoc(codeRef);
      if (!codeSnap.exists()) {
        await setDoc(codeRef, {
          uid: profile.uid,
          contactCode: profile.contactCode,
          displayName: profile.displayName,
          photoURL: profile.photoURL,
          about: profile.about,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `contactCodes/${profile.contactCode}`);
    }
    await ensureSelfNotesChat(profile.uid, profile.displayName, profile.photoURL, profile.contactCode);
    return profile;
  }

  // Generate an unused Contact Code
  let contactCode = generateRandomContactCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const checkSnap = await getDoc(doc(db, 'contactCodes', contactCode));
      if (!checkSnap.exists()) break;
      contactCode = generateRandomContactCode();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `contactCodes/${contactCode}`);
    }
  }

  const displayName = clampStr(
    firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Chatly User',
    CHATLY_LIMITS.NAME_MAX,
    'Chatly User'
  );
  const email = clampStr(firebaseUser.email, CHATLY_LIMITS.EMAIL_MAX, 'user@chatly.app');
  const photoURL = clampStr(firebaseUser.photoURL, CHATLY_LIMITS.PHOTO_MAX, '');
  const about = 'Hey there! Add me on Chatly with my Contact Code.';

  try {
    await setDoc(userRef, {
      uid: firebaseUser.uid,
      displayName,
      email,
      photoURL,
      about,
      contactCode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, userPath);
  }

  try {
    await setDoc(doc(db, 'contactCodes', contactCode), {
      uid: firebaseUser.uid,
      contactCode,
      displayName,
      photoURL,
      about,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `contactCodes/${contactCode}`);
  }

  await ensureSelfNotesChat(firebaseUser.uid, displayName, photoURL, contactCode);

  try {
    const freshSnap = await getDoc(userRef);
    return freshSnap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }
}

async function ensureSelfNotesChat(
  uid: string,
  displayName: string,
  photoURL: string,
  contactCode: string
): Promise<void> {
  const selfChatId = getDirectChatId(uid, uid);
  try {
    const selfChatRef = doc(db, 'chats', selfChatId);
    const selfChatSnap = await getDoc(selfChatRef);
    if (!selfChatSnap.exists()) {
      await setDoc(selfChatRef, {
        id: selfChatId,
        type: 'direct',
        title: clampStr(`${displayName} (You)`, CHATLY_LIMITS.TITLE_MAX, 'Saved Notes'),
        photoURL: clampStr(photoURL, CHATLY_LIMITS.PHOTO_MAX, ''),
        participantIds: [uid],
        createdBy: uid,
        lastMessageText: `Your Chatly Contact Code is ${contactCode}. Share it to connect instantly.`,
        lastMessageType: 'system',
        lastMessageSenderId: uid,
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'chats', selfChatId, 'members', uid), {
        uid,
        role: 'admin',
        displayName: clampStr(displayName, CHATLY_LIMITS.NAME_MAX, 'Chatly User'),
        photoURL: clampStr(photoURL, CHATLY_LIMITS.PHOTO_MAX, ''),
        contactCode,
        joinedAt: serverTimestamp(),
      });

      const welcomeMsgId = createId('msg');
      await setDoc(doc(db, 'chats', selfChatId, 'messages', welcomeMsgId), {
        id: welcomeMsgId,
        chatId: selfChatId,
        senderId: uid,
        senderName: clampStr(displayName, CHATLY_LIMITS.NAME_MAX, 'Chatly User'),
        type: 'system',
        text: `Welcome to Chatly! Your personal Contact Code is ${contactCode}. Use this thread for Saved Notes, or add friends by entering their Contact Code.`,
        codeLanguage: '',
        imageUrl: '',
        sharedContactCode: contactCode,
        sharedContactName: clampStr(displayName, CHATLY_LIMITS.NAME_MAX, 'Chatly User'),
        voiceDurationSec: 0,
        replyToId: '',
        replyToText: '',
        replyToSender: '',
        reactions: [],
        isStarred: false,
        deletedForAll: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `chats/${selfChatId}`);
  }
}

export async function updateUserProfile(
  profile: UserProfile,
  updates: { displayName: string; about: string }
): Promise<void> {
  const displayName = clampStr(updates.displayName, CHATLY_LIMITS.NAME_MAX, profile.displayName);
  const about = clampStr(updates.about, CHATLY_LIMITS.ABOUT_MAX, '');

  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      displayName,
      about,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${profile.uid}`);
  }

  try {
    await updateDoc(doc(db, 'contactCodes', profile.contactCode), {
      displayName,
      about,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `contactCodes/${profile.contactCode}`);
  }
}

export async function regenerateUserContactCode(profile: UserProfile): Promise<string> {
  let nextCode = generateRandomContactCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const snap = await getDoc(doc(db, 'contactCodes', nextCode));
      if (!snap.exists()) break;
      nextCode = generateRandomContactCode();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `contactCodes/${nextCode}`);
    }
  }

  try {
    await setDoc(doc(db, 'contactCodes', nextCode), {
      uid: profile.uid,
      contactCode: nextCode,
      displayName: profile.displayName,
      photoURL: profile.photoURL,
      about: profile.about,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `contactCodes/${nextCode}`);
  }

  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      contactCode: nextCode,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${profile.uid}`);
  }

  if (profile.contactCode && profile.contactCode !== nextCode) {
    try {
      await deleteDoc(doc(db, 'contactCodes', profile.contactCode));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `contactCodes/${profile.contactCode}`);
    }
  }

  return nextCode;
}

export async function lookupContactByCode(rawCode: string): Promise<ContactCodeEntry | null> {
  const code = normalizeContactCode(rawCode);
  if (!isValidContactCodeFormat(code)) {
    return null;
  }

  const path = `contactCodes/${code}`;
  try {
    const snap = await getDoc(doc(db, 'contactCodes', code));
    if (!snap.exists()) return null;
    return snap.data() as ContactCodeEntry;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function addContactAndStartChat(
  myProfile: UserProfile,
  entry: ContactCodeEntry,
  customNickname?: string
): Promise<string> {
  const nickname = clampStr(customNickname || entry.displayName, CHATLY_LIMITS.NAME_MAX, entry.displayName);
  const contactPath = `users/${myProfile.uid}/contacts/${entry.uid}`;

  try {
    const contactRef = doc(db, 'users', myProfile.uid, 'contacts', entry.uid);
    const existingContact = await getDoc(contactRef);
    if (existingContact.exists()) {
      await updateDoc(contactRef, {
        nickname,
        displayName: clampStr(entry.displayName, CHATLY_LIMITS.NAME_MAX),
        photoURL: clampStr(entry.photoURL, CHATLY_LIMITS.PHOTO_MAX),
        about: clampStr(entry.about, CHATLY_LIMITS.ABOUT_MAX),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(contactRef, {
        contactUid: entry.uid,
        contactCode: entry.contactCode,
        nickname,
        displayName: clampStr(entry.displayName, CHATLY_LIMITS.NAME_MAX),
        photoURL: clampStr(entry.photoURL, CHATLY_LIMITS.PHOTO_MAX),
        about: clampStr(entry.about, CHATLY_LIMITS.ABOUT_MAX),
        isPinned: false,
        isMuted: false,
        isBlocked: false,
        addedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, contactPath);
  }

  return ensureDirectChat(myProfile, {
    uid: entry.uid,
    displayName: nickname,
    photoURL: entry.photoURL,
    contactCode: entry.contactCode,
  });
}

export async function ensureDirectChat(
  myProfile: UserProfile,
  peer: { uid: string; displayName: string; photoURL: string; contactCode: string }
): Promise<string> {
  const chatId = getDirectChatId(myProfile.uid, peer.uid);
  const chatPath = `chats/${chatId}`;
  const chatRef = doc(db, 'chats', chatId);

  try {
    const chatSnap = await getDoc(chatRef);
    if (!chatSnap.exists()) {
      const isSelf = myProfile.uid === peer.uid;
      const participants = isSelf ? [myProfile.uid] : [myProfile.uid, peer.uid].sort();
      await setDoc(chatRef, {
        id: chatId,
        type: 'direct',
        title: isSelf ? `${myProfile.displayName} (You)` : clampStr(peer.displayName, CHATLY_LIMITS.TITLE_MAX),
        photoURL: clampStr(peer.photoURL, CHATLY_LIMITS.PHOTO_MAX),
        participantIds: participants,
        createdBy: myProfile.uid,
        lastMessageText: 'Connected via Chatly Contact Code',
        lastMessageType: 'system',
        lastMessageSenderId: myProfile.uid,
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'chats', chatId, 'members', myProfile.uid), {
        uid: myProfile.uid,
        role: 'admin',
        displayName: myProfile.displayName,
        photoURL: myProfile.photoURL,
        contactCode: myProfile.contactCode,
        joinedAt: serverTimestamp(),
      });

      if (!isSelf) {
        await setDoc(doc(db, 'chats', chatId, 'members', peer.uid), {
          uid: peer.uid,
          role: 'member',
          displayName: clampStr(peer.displayName, CHATLY_LIMITS.NAME_MAX),
          photoURL: clampStr(peer.photoURL, CHATLY_LIMITS.PHOTO_MAX),
          contactCode: peer.contactCode,
          joinedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, chatPath);
  }

  return chatId;
}

export async function createGroupChat(
  myProfile: UserProfile,
  title: string,
  members: SavedContact[]
): Promise<string> {
  const chatId = createId('grp');
  const participantIds = Array.from(
    new Set([myProfile.uid, ...members.map((m) => m.contactUid)])
  ).slice(0, CHATLY_LIMITS.PARTICIPANTS_MAX);
  const safeTitle = clampStr(title, CHATLY_LIMITS.TITLE_MAX, 'New Group');

  try {
    await setDoc(doc(db, 'chats', chatId), {
      id: chatId,
      type: 'group',
      title: safeTitle,
      photoURL: '',
      participantIds,
      createdBy: myProfile.uid,
      lastMessageText: `${myProfile.displayName} created group "${safeTitle}"`,
      lastMessageType: 'system',
      lastMessageSenderId: myProfile.uid,
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'chats', chatId, 'members', myProfile.uid), {
      uid: myProfile.uid,
      role: 'admin',
      displayName: myProfile.displayName,
      photoURL: myProfile.photoURL,
      contactCode: myProfile.contactCode,
      joinedAt: serverTimestamp(),
    });

    for (const member of members.slice(0, CHATLY_LIMITS.PARTICIPANTS_MAX - 1)) {
      if (member.contactUid === myProfile.uid) continue;
      await setDoc(doc(db, 'chats', chatId, 'members', member.contactUid), {
        uid: member.contactUid,
        role: 'member',
        displayName: clampStr(member.nickname || member.displayName, CHATLY_LIMITS.NAME_MAX),
        photoURL: clampStr(member.photoURL, CHATLY_LIMITS.PHOTO_MAX),
        contactCode: member.contactCode,
        joinedAt: serverTimestamp(),
      });
    }

    const msgId = createId('msg');
    await setDoc(doc(db, 'chats', chatId, 'messages', msgId), {
      id: msgId,
      chatId,
      senderId: myProfile.uid,
      senderName: myProfile.displayName,
      type: 'system',
      text: `${myProfile.displayName} created group "${safeTitle}" with ${participantIds.length} participants`,
      codeLanguage: '',
      imageUrl: '',
      sharedContactCode: '',
      sharedContactName: '',
      voiceDurationSec: 0,
      replyToId: '',
      replyToText: '',
      replyToSender: '',
      reactions: [],
      isStarred: false,
      deletedForAll: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `chats/${chatId}`);
  }

  return chatId;
}

export async function updateContactDetails(
  myUid: string,
  contactUid: string,
  patch: Partial<Pick<SavedContact, 'nickname' | 'isPinned' | 'isMuted' | 'isBlocked'>>
): Promise<void> {
  const path = `users/${myUid}/contacts/${contactUid}`;
  const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.nickname !== undefined) {
    cleanPatch.nickname = clampStr(patch.nickname, CHATLY_LIMITS.NAME_MAX, 'Contact');
  }
  if (patch.isPinned !== undefined) cleanPatch.isPinned = patch.isPinned;
  if (patch.isMuted !== undefined) cleanPatch.isMuted = patch.isMuted;
  if (patch.isBlocked !== undefined) cleanPatch.isBlocked = patch.isBlocked;

  try {
    await updateDoc(doc(db, 'users', myUid, 'contacts', contactUid), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSavedContact(myUid: string, contactUid: string): Promise<void> {
  const path = `users/${myUid}/contacts/${contactUid}`;
  try {
    await deleteDoc(doc(db, 'users', myUid, 'contacts', contactUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertChatMeta(
  myUid: string,
  chatId: string,
  patch: { isPinned?: boolean; isMuted?: boolean; isArchived?: boolean; markRead?: boolean }
): Promise<void> {
  const path = `users/${myUid}/chatMeta/${chatId}`;
  const ref = doc(db, 'users', myUid, 'chatMeta', chatId);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        chatId,
        isPinned: patch.isPinned ?? false,
        isMuted: patch.isMuted ?? false,
        isArchived: patch.isArchived ?? false,
        lastReadAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const updatePayload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (patch.isPinned !== undefined) updatePayload.isPinned = patch.isPinned;
      if (patch.isMuted !== undefined) updatePayload.isMuted = patch.isMuted;
      if (patch.isArchived !== undefined) updatePayload.isArchived = patch.isArchived;
      if (patch.markRead) updatePayload.lastReadAt = serverTimestamp();
      await updateDoc(ref, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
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
): Promise<void> {
  const msgId = createId('msg');
  const msgPath = `chats/${chatId}/messages/${msgId}`;
  const safeText = clampStr(input.text, CHATLY_LIMITS.MESSAGE_TEXT_MAX);
  const previewText = clampStr(
    input.type === 'code'
      ? `</> Code (${input.codeLanguage || 'ts'}): ${safeText.split('\n')[0]}`
      : input.type === 'contact'
        ? `Contact Card: ${input.sharedContactName || input.sharedContactCode}`
        : input.type === 'voice'
          ? `Voice message (${input.voiceDurationSec || 3}s)`
          : input.type === 'image'
            ? safeText || 'Photo'
            : safeText,
    CHATLY_LIMITS.LAST_MESSAGE_MAX,
    'Message'
  );

  try {
    await setDoc(doc(db, 'chats', chatId, 'messages', msgId), {
      id: msgId,
      chatId,
      senderId: sender.uid,
      senderName: sender.displayName,
      type: input.type,
      text: safeText,
      codeLanguage: clampStr(input.codeLanguage, CHATLY_LIMITS.CODE_LANG_MAX),
      imageUrl: clampStr(input.imageUrl, CHATLY_LIMITS.IMAGE_URL_MAX),
      sharedContactCode: clampStr(input.sharedContactCode, 20),
      sharedContactName: clampStr(input.sharedContactName, CHATLY_LIMITS.NAME_MAX),
      voiceDurationSec: Math.max(0, Math.min(600, input.voiceDurationSec ?? 0)),
      replyToId: clampStr(input.replyTo?.id, CHATLY_LIMITS.ID_MAX),
      replyToText: clampStr(input.replyTo?.text, CHATLY_LIMITS.REPLY_TEXT_MAX),
      replyToSender: clampStr(input.replyTo?.senderName, CHATLY_LIMITS.NAME_MAX),
      reactions: [],
      isStarred: false,
      deletedForAll: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, msgPath);
  }

  try {
    await updateDoc(doc(db, 'chats', chatId), {
      lastMessageText: previewText,
      lastMessageType: input.type,
      lastMessageSenderId: sender.uid,
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chats/${chatId}`);
  }
}

export async function toggleMessageReaction(
  chatId: string,
  message: ChatMessage,
  emoji: string,
  uid: string
): Promise<void> {
  if (message.deletedForAll) return;
  const entry = `${uid}:${emoji}`;
  const filtered = message.reactions.filter((r) => !r.startsWith(`${uid}:`));
  const nextReactions = message.reactions.includes(entry)
    ? filtered
    : [...filtered, entry].slice(0, CHATLY_LIMITS.REACTIONS_MAX);

  try {
    await updateDoc(doc(db, 'chats', chatId, 'messages', message.id), {
      reactions: nextReactions,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chats/${chatId}/messages/${message.id}`);
  }
}

export async function toggleMessageStar(chatId: string, message: ChatMessage): Promise<void> {
  if (message.deletedForAll) return;
  try {
    await updateDoc(doc(db, 'chats', chatId, 'messages', message.id), {
      isStarred: !message.isStarred,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chats/${chatId}/messages/${message.id}`);
  }
}

export async function deleteMessageForEveryone(chatId: string, message: ChatMessage): Promise<void> {
  if (message.deletedForAll) return;
  try {
    await updateDoc(doc(db, 'chats', chatId, 'messages', message.id), {
      deletedForAll: true,
      text: 'This message was deleted',
      imageUrl: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chats/${chatId}/messages/${message.id}`);
  }
}

export async function updateTypingIndicator(
  chatId: string,
  profile: UserProfile,
  isTyping: boolean
): Promise<void> {
  const path = `chats/${chatId}/typing/${profile.uid}`;
  try {
    await setDoc(doc(db, 'chats', chatId, 'typing', profile.uid), {
      uid: profile.uid,
      displayName: profile.displayName,
      isTyping,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function postUserStatus(
  profile: UserProfile,
  text: string,
  bgColor: string
): Promise<void> {
  const id = createId('st');
  const path = `users/${profile.uid}/statuses/${id}`;
  try {
    await setDoc(doc(db, 'users', profile.uid, 'statuses', id), {
      id,
      authorId: profile.uid,
      authorName: profile.displayName,
      authorCode: profile.contactCode,
      text: clampStr(text, CHATLY_LIMITS.STATUS_TEXT_MAX, 'Hello Chatly!'),
      bgColor: clampStr(bgColor, 32, '#00A884'),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteUserStatus(uid: string, statusId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'statuses', statusId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/statuses/${statusId}`);
  }
}

export async function fetchContactsStatuses(
  myUid: string,
  contacts: SavedContact[]
): Promise<UserStatus[]> {
  const uidsToCheck = Array.from(new Set([myUid, ...contacts.map((c) => c.contactUid)])).slice(0, 20);
  const allStatuses: UserStatus[] = [];

  for (const uid of uidsToCheck) {
    const path = `users/${uid}/statuses`;
    try {
      const q = query(collection(db, 'users', uid, 'statuses'), orderBy('createdAt', 'desc'), limit(10));
      const snap = await getDocs(q);
      snap.forEach((d) => {
        allStatuses.push(d.data() as UserStatus);
      });
    } catch {
      // Contact might not have saved us back yet; skip cleanly without crashing
    }
  }

  return allStatuses.sort((a, b) => {
    const ta = a.createdAt?.toMillis?.() ?? 0;
    const tb = b.createdAt?.toMillis?.() ?? 0;
    return tb - ta;
  });
}

export async function createCallRecord(
  chatId: string,
  caller: UserProfile,
  calleeName: string,
  callType: 'audio' | 'video'
): Promise<string> {
  const callId = createId('call');
  const path = `chats/${chatId}/calls/${callId}`;
  try {
    await setDoc(doc(db, 'chats', chatId, 'calls', callId), {
      id: callId,
      chatId,
      callerId: caller.uid,
      callerName: caller.displayName,
      calleeName: clampStr(calleeName, CHATLY_LIMITS.NAME_MAX, 'Contact'),
      callType,
      status: 'ringing',
      durationSec: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return callId;
}

export async function updateCallRecord(
  chatId: string,
  callId: string,
  status: 'connected' | 'ended' | 'missed',
  durationSec: number
): Promise<void> {
  const path = `chats/${chatId}/calls/${callId}`;
  try {
    await updateDoc(doc(db, 'chats', chatId, 'calls', callId), {
      status,
      durationSec: Math.max(0, Math.floor(durationSec)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
