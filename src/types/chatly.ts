import type { Timestamp } from 'firebase/firestore';

export const CHATLY_LIMITS = {
  ID_MAX: 128,
  NAME_MAX: 80,
  EMAIL_MAX: 160,
  PHOTO_MAX: 500,
  ABOUT_MAX: 140,
  CONTACT_CODE_REGEX: /^CHLY-[A-Z0-9]{4}-[A-Z0-9]{2}$/,
  TITLE_MAX: 100,
  LAST_MESSAGE_MAX: 300,
  MESSAGE_TEXT_MAX: 4000,
  CODE_LANG_MAX: 40,
  IMAGE_URL_MAX: 1000,
  REPLY_TEXT_MAX: 200,
  STATUS_TEXT_MAX: 300,
  PARTICIPANTS_MAX: 20,
  REACTIONS_MAX: 20,
} as const;

export type MessageType = 'text' | 'code' | 'image' | 'contact' | 'voice' | 'call' | 'system';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  about: string;
  contactCode: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ContactCodeEntry {
  uid: string;
  contactCode: string;
  displayName: string;
  photoURL: string;
  about: string;
  updatedAt: Timestamp;
}

export interface SavedContact {
  contactUid: string;
  contactCode: string;
  nickname: string;
  displayName: string;
  photoURL: string;
  about: string;
  isPinned: boolean;
  isMuted: boolean;
  isBlocked: boolean;
  addedAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ChatMeta {
  chatId: string;
  isPinned: boolean;
  isMuted: boolean;
  isArchived: boolean;
  lastReadAt: Timestamp;
  updatedAt: Timestamp;
}

export interface UserStatus {
  id: string;
  authorId: string;
  authorName: string;
  authorCode: string;
  text: string;
  bgColor: string;
  createdAt: Timestamp;
}

export interface ChatRoom {
  id: string;
  type: 'direct' | 'group';
  title: string;
  photoURL: string;
  participantIds: string[];
  createdBy: string;
  lastMessageText: string;
  lastMessageType: MessageType;
  lastMessageSenderId: string;
  lastMessageAt: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ChatMember {
  uid: string;
  role: 'admin' | 'member';
  displayName: string;
  photoURL: string;
  contactCode: string;
  joinedAt: Timestamp;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  type: MessageType;
  text: string;
  codeLanguage: string;
  imageUrl: string;
  sharedContactCode: string;
  sharedContactName: string;
  voiceDurationSec: number;
  replyToId: string;
  replyToText: string;
  replyToSender: string;
  reactions: string[];
  isStarred: boolean;
  deletedForAll: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface TypingStatus {
  uid: string;
  displayName: string;
  isTyping: boolean;
  updatedAt: Timestamp;
}

export interface CallLog {
  id: string;
  chatId: string;
  callerId: string;
  callerName: string;
  calleeName: string;
  callType: 'audio' | 'video';
  status: 'ringing' | 'connected' | 'ended' | 'missed';
  durationSec: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
