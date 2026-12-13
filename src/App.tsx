import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  CircleDashed,
  Code2,
  Copy,
  Image as ImageIcon,
  Info,
  MessageSquare,
  Mic,
  Moon,
  Paperclip,
  Phone,
  Pin,
  QrCode,
  Search,
  Send,
  Smile,
  Square,
  Sun,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  createCallRecord,
  createProfileAccount,
  deleteMessageForEveryone,
  deleteSavedContact,
  deleteUserStatus,
  ensureDirectChat,
  fetchChatDetail,
  fetchChats,
  fetchContactsStatuses,
  fetchSavedContacts,
  getCurrentSession,
  isSafeImageUrl,
  isValidContactCodeFormat,
  lookupContactByCode,
  normalizeContactCode,
  postUserStatus,
  sendChatMessage,
  setProfileSyncListener,
  subscribeToChatlyEvents,
  toggleMessageReaction,
  toggleMessageStar,
  updateCallRecord,
  updateContactDetails,
  updateTypingIndicator,
  updateUserProfile,
  upsertChatMeta,
} from './services/chatlyService';
import type {
  CallLog,
  ChatMember,
  ChatMessage,
  ChatMeta,
  ChatRoom,
  SavedContact,
  TypingStatus,
  UserProfile,
  UserStatus,
} from './types/chatly';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { CallOverlay } from './components/CallOverlay';
import { ChatInfoDrawer } from './components/ChatInfoDrawer';
import { CodeSnippetModal } from './components/CodeSnippetModal';
import { ContactCodeModal } from './components/ContactCodeModal';
import { MessageBubble } from './components/MessageBubble';
import { NewGroupModal } from './components/NewGroupModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ShareContactModal } from './components/ShareContactModal';
import { StatusView } from './components/StatusView';

type NavTab = 'chats' | 'contacts' | 'status' | 'calls' | 'profile';
type ChatFilter = 'all' | 'unread' | 'pinned' | 'groups';

const COMPOSER_EMOJIS = [
  '😀', '😂', '🥰', '😎', '🤔', '👍', '🙌', '🔥',
  '🎉', '❤️', '💯', '🚀', '💻', '☕', '✅', '⚡',
  '🙏', '✨', '👀', '😅', '🤝', '📌', '🎯', '👋',
];

function formatListTime(ts?: number): string {
  if (!ts) return '';
  const date = new Date(ts);
  const now = new Date();
  const isSameDay =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();
  if (isSameDay) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function getDateLabel(ts?: number): string {
  const date = ts ? new Date(ts) : new Date();
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const msgStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((todayStart - msgStart) / 86400000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

export default function App() {
  // Theme state synced with html.dark
  const [isDark, setIsDark] = useState<boolean>(() => {
    return localStorage.getItem('chatly-theme') === 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      localStorage.setItem('chatly-theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('chatly-theme', 'light');
    }
  }, [isDark]);

  // Session & profile state
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [myProfile, setMyProfile] = useState<UserProfile | null>(null);

  // Real-time synced collections
  const [contacts, setContacts] = useState<SavedContact[]>([]);
  const [chats, setChats] = useState<ChatRoom[]>([]);
  const [chatMetas, setChatMetas] = useState<Record<string, ChatMeta>>({});
  const [statuses, setStatuses] = useState<UserStatus[]>([]);

  // Active chat state
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatMembers, setChatMembers] = useState<ChatMember[]>([]);
  const [typingList, setTypingList] = useState<TypingStatus[]>([]);
  const [activeCall, setActiveCall] = useState<CallLog | null>(null);

  // Navigation & UI state
  const [navTab, setNavTab] = useState<NavTab>('chats');
  const [chatFilter, setChatFilter] = useState<ChatFilter>('all');
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [inChatSearch, setInChatSearch] = useState('');
  const [showInChatSearch, setShowInChatSearch] = useState(false);
  const [showInfoDrawer, setShowInfoDrawer] = useState(false);

  // Modals & Popovers
  const [codeModalOpen, setCodeModalOpen] = useState(false);
  const [codeModalTab, setCodeModalTab] = useState<'add' | 'mine'>('add');
  const [codeModalPrefill, setCodeModalPrefill] = useState('');
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [snippetModalOpen, setSnippetModalOpen] = useState(false);
  const [shareContactModalOpen, setShareContactModalOpen] = useState(false);
  const [imagePromptOpen, setImagePromptOpen] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [imageCaptionInput, setImageCaptionInput] = useState('');
  const [imageUrlError, setImageUrlError] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Composer state
  const [composerText, setComposerText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);

  // Quick Code Contacts tab state
  const [inlineCodeInput, setInlineCodeInput] = useState('');
  const [inlineCodeFeedback, setInlineCodeFeedback] = useState<string | null>(null);
  const [copiedOwnCode, setCopiedOwnCode] = useState(false);

  // Profile edit state
  const [profileNameDraft, setProfileNameDraft] = useState('');
  const [profileAboutDraft, setProfileAboutDraft] = useState('');
  const [profilePhotoDraft, setProfilePhotoDraft] = useState('');
  const [profileErrorMsg, setProfileErrorMsg] = useState<string | null>(null);
  const [profileSavedMsg, setProfileSavedMsg] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const lastTypingWriteRef = useRef<number>(0);
  const typingTimeoutRef = useRef<number | null>(null);
  const activeChatIdRef = useRef<string | null>(null);
  activeChatIdRef.current = activeChatId;

  const uid = myProfile?.uid;

  const refreshWorkspace = useCallback(async () => {
    if (!myProfile?.uid) return;
    try {
      const [contactList, chatData, statusList] = await Promise.all([
        fetchSavedContacts(myProfile.uid),
        fetchChats(myProfile.uid),
        fetchContactsStatuses(myProfile.uid),
      ]);
      setContacts(contactList);
      setChats(chatData.chats);
      setChatMetas(chatData.chatMetas);
      setStatuses(statusList);
    } catch {
      // Keep existing UI state if a background refresh fails transiently
    }
  }, [myProfile?.uid]);

  const refreshActiveChat = useCallback(
    async (chatId: string) => {
      try {
        const detail = await fetchChatDetail(chatId, myProfile?.uid);
        setMessages(detail.messages);
        setChatMembers(detail.members);
        setTypingList(detail.typing);
        setActiveCall(detail.activeCall);
      } catch {
        // Keep active chat messages on transient refresh failure
      }
    },
    [myProfile?.uid]
  );

  const initSession = useCallback(async () => {
    setAuthReady(false);
    setAuthError(null);
    try {
      const user = await getCurrentSession();
      setMyProfile(user);
      if (user) {
        setProfileNameDraft(user.displayName);
        setProfileAboutDraft(user.about);
        setProfilePhotoDraft(user.photoURL);
      }
    } catch {
      setMyProfile(null);
    } finally {
      setAuthReady(true);
    }
  }, []);

  // 1. Restore existing Chatly profile or show Name & Profile creation screen
  useEffect(() => {
    setProfileSyncListener((syncedUser) => {
      setMyProfile(syncedUser);
      setProfileNameDraft(syncedUser.displayName);
      setProfileAboutDraft(syncedUser.about);
      setProfilePhotoDraft(syncedUser.photoURL);
    });
    void initSession();
    return () => setProfileSyncListener(null);
  }, [initSession]);

  const handleCreateProfile = async (input: {
    displayName: string;
    about: string;
    photoURL: string;
  }) => {
    setAuthError(null);
    const created = await createProfileAccount(input);
    setMyProfile(created);
    setProfileNameDraft(created.displayName);
    setProfileAboutDraft(created.about);
    setProfilePhotoDraft(created.photoURL);
  };

  // 2. Load workspace data & subscribe to real-time SSE stream
  useEffect(() => {
    if (!authReady || !uid) return;

    void refreshWorkspace();

    const unsubscribe = subscribeToChatlyEvents((event, payload) => {
      const currentChatId = activeChatIdRef.current;

      if (event === 'chat:updated') {
        void fetchChats(uid)
          .then((data) => {
            setChats(data.chats);
            setChatMetas(data.chatMetas);
          })
          .catch(() => {});
        void fetchSavedContacts(uid)
          .then(setContacts)
          .catch(() => {});
        if (currentChatId && payload.chatId === currentChatId) {
          void refreshActiveChat(currentChatId);
        }
      } else if (event === 'message:created') {
        const msg = payload.message as ChatMessage | undefined;
        if (currentChatId && payload.chatId === currentChatId && msg) {
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          void upsertChatMeta(uid, currentChatId, { markRead: true }).catch(() => {});
          setChatMetas((prev) => ({
            ...prev,
            [currentChatId]: {
              chatId: currentChatId,
              isPinned: prev[currentChatId]?.isPinned ?? false,
              isMuted: prev[currentChatId]?.isMuted ?? false,
              isArchived: prev[currentChatId]?.isArchived ?? false,
              lastReadAt: Date.now(),
              updatedAt: Date.now(),
            },
          }));
        }
        void fetchChats(uid)
          .then((data) => {
            setChats(data.chats);
            setChatMetas(data.chatMetas);
          })
          .catch(() => {});
      } else if (event === 'message:updated') {
        const msg = payload.message as ChatMessage | undefined;
        if (currentChatId && payload.chatId === currentChatId && msg) {
          setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
        }
      } else if (event === 'typing:updated') {
        if (currentChatId && payload.chatId === currentChatId && Array.isArray(payload.typing)) {
          setTypingList(payload.typing as TypingStatus[]);
        }
      } else if (event === 'call:updated') {
        if (currentChatId && payload.chatId === currentChatId) {
          const call = payload.call as CallLog | undefined;
          setActiveCall(
            call && (call.status === 'ringing' || call.status === 'connected') ? call : null
          );
        }
      } else if (event === 'status:updated') {
        void fetchContactsStatuses(uid)
          .then(setStatuses)
          .catch(() => {});
      }
    }, uid);

    return unsubscribe;
  }, [authReady, uid, refreshWorkspace, refreshActiveChat]);

  // 3. Refresh statuses when Status tab opened
  useEffect(() => {
    if (!authReady || !uid || navTab !== 'status') return;
    let cancelled = false;
    fetchContactsStatuses(uid)
      .then((list) => {
        if (!cancelled) setStatuses(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authReady, uid, navTab]);

  // 4. Load active chat messages, members, typing, and active call
  useEffect(() => {
    if (!authReady || !uid || !activeChatId) {
      setMessages([]);
      setChatMembers([]);
      setTypingList([]);
      setActiveCall(null);
      return;
    }

    let cancelled = false;
    fetchChatDetail(activeChatId, uid)
      .then((detail) => {
        if (cancelled) return;
        setMessages(detail.messages);
        setChatMembers(detail.members);
        setTypingList(detail.typing);
        setActiveCall(detail.activeCall);
      })
      .catch(() => {});

    upsertChatMeta(uid, activeChatId, { markRead: true })
      .then(() => {
        if (cancelled) return;
        const now = Date.now();
        setChatMetas((prev) => ({
          ...prev,
          [activeChatId]: {
            chatId: activeChatId,
            isPinned: prev[activeChatId]?.isPinned ?? false,
            isMuted: prev[activeChatId]?.isMuted ?? false,
            isArchived: prev[activeChatId]?.isArchived ?? false,
            lastReadAt: now,
            updatedAt: now,
          },
        }));
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [authReady, uid, activeChatId]);

  // Auto-scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeChatId]);

  // Voice recording timer
  useEffect(() => {
    if (!isRecordingVoice) {
      setVoiceSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setVoiceSeconds((s) => Math.min(300, s + 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecordingVoice]);

  const contactsByUid = useMemo(() => {
    const map: Record<string, SavedContact> = {};
    for (const c of contacts) map[c.contactUid] = c;
    return map;
  }, [contacts]);

  // Helper to resolve display metadata for any chat room
  const resolveChatDisplay = (chat: ChatRoom) => {
    if (chat.type === 'group') {
      return {
        name: chat.title || 'Group Chat',
        photo: chat.photoURL,
        contactCode: `${chat.participantIds.length} members`,
        about: 'Group conversation',
        savedContact: undefined,
      };
    }
    const peerUid = chat.participantIds.find((id) => id !== uid);
    if (!peerUid) {
      return {
        name: `${myProfile?.displayName || 'You'} (Saved Notes)`,
        photo: myProfile?.photoURL || '',
        contactCode: myProfile?.contactCode,
        about: 'Message yourself · Notes, code snippets, and links',
        savedContact: undefined,
      };
    }
    const saved = contactsByUid[peerUid];
    if (saved) {
      return {
        name: saved.nickname || saved.displayName,
        photo: saved.photoURL,
        contactCode: saved.contactCode,
        about: saved.about,
        savedContact: saved,
      };
    }
    return {
      name: chat.title || 'Chatly Contact',
      photo: chat.photoURL,
      contactCode: undefined,
      about: 'Connected via Chatly',
      savedContact: undefined,
    };
  };

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || null,
    [chats, activeChatId]
  );

  const activeChatDisplay = useMemo(() => {
    if (!activeChat) return null;
    const base = resolveChatDisplay(activeChat);
    if (activeChat.type === 'direct' && !base.contactCode) {
      const peerMember = chatMembers.find((m) => m.uid !== uid);
      if (peerMember) {
        return {
          ...base,
          name: base.savedContact?.nickname || peerMember.displayName || base.name,
          photo: peerMember.photoURL || base.photo,
          contactCode: peerMember.contactCode,
        };
      }
    }
    return base;
  }, [activeChat, chatMembers, contactsByUid, uid, myProfile]);

  const isUnreadChat = (chat: ChatRoom): boolean => {
    if (chat.lastMessageSenderId === uid) return false;
    const meta = chatMetas[chat.id];
    if (!meta?.lastReadAt) return true;
    const msgMs = chat.lastMessageAt || 0;
    const readMs = meta.lastReadAt || 0;
    return msgMs > readMs;
  };

  const filteredChats = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    const sorted = [...chats].sort((a, b) => {
      const pinA = chatMetas[a.id]?.isPinned ? 1 : 0;
      const pinB = chatMetas[b.id]?.isPinned ? 1 : 0;
      if (pinA !== pinB) return pinB - pinA;
      return (b.lastMessageAt || 0) - (a.lastMessageAt || 0);
    });

    return sorted.filter((chat) => {
      const meta = chatMetas[chat.id];
      if (chatFilter === 'unread' && !isUnreadChat(chat)) return false;
      if (chatFilter === 'pinned' && !meta?.isPinned) return false;
      if (chatFilter === 'groups' && chat.type !== 'group') return false;

      if (!q) return true;
      const resolved = resolveChatDisplay(chat);
      return (
        resolved.name.toLowerCase().includes(q) ||
        (resolved.contactCode?.toLowerCase().includes(q) ?? false) ||
        chat.lastMessageText.toLowerCase().includes(q)
      );
    });
  }, [chats, chatMetas, chatFilter, sidebarSearch, contactsByUid, uid, myProfile]);

  const filteredContacts = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.nickname.toLowerCase().includes(q) ||
        c.displayName.toLowerCase().includes(q) ||
        c.contactCode.toLowerCase().includes(q)
    );
  }, [contacts, sidebarSearch]);

  const visibleMessages = useMemo(() => {
    const q = inChatSearch.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q) ||
        m.sharedContactCode.toLowerCase().includes(q)
    );
  }, [messages, inChatSearch]);

  const activeTypers = useMemo(() => {
    const now = Date.now();
    return typingList.filter((t) => {
      if (t.uid === uid || !t.isTyping) return false;
      const updatedMs = t.updatedAt || now;
      return now - updatedMs < 8000;
    });
  }, [typingList, uid]);

  const openCodeModal = (tab: 'add' | 'mine', prefill = '') => {
    setCodeModalTab(tab);
    setCodeModalPrefill(prefill);
    setCodeModalOpen(true);
  };

  const handleComposerChange = (value: string) => {
    setComposerText(value);
    if (!activeChatId || !myProfile) return;

    const now = Date.now();
    if (value.trim().length > 0 && now - lastTypingWriteRef.current > 1800) {
      lastTypingWriteRef.current = now;
      updateTypingIndicator(activeChatId, myProfile, true).catch(() => {});
    }

    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      if (activeChatId && myProfile) {
        updateTypingIndicator(activeChatId, myProfile, false).catch(() => {});
      }
    }, 2500);
  };

  const handleSendText = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeChatId || !myProfile || !composerText.trim()) return;
    const textToSend = composerText.trim();
    const currentReply = replyTo;

    setComposerText('');
    setReplyTo(null);
    setShowEmojiPicker(false);
    setShowAttachMenu(false);

    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    updateTypingIndicator(activeChatId, myProfile, false).catch(() => {});

    const created = await sendChatMessage(activeChatId, myProfile, {
      type: 'text',
      text: textToSend,
      replyTo: currentReply,
    });
    setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
    void fetchChats(myProfile.uid)
      .then((data) => {
        setChats(data.chats);
        setChatMetas(data.chatMetas);
      })
      .catch(() => {});
  };

  const handleToggleVoiceRecord = async () => {
    if (!activeChatId || !myProfile) return;
    if (!isRecordingVoice) {
      setIsRecordingVoice(true);
      return;
    }
    const duration = Math.max(1, voiceSeconds);
    setIsRecordingVoice(false);
    const created = await sendChatMessage(activeChatId, myProfile, {
      type: 'voice',
      text: `Voice note (${duration}s)`,
      voiceDurationSec: duration,
      replyTo,
    });
    setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
    setReplyTo(null);
    void fetchChats(myProfile.uid)
      .then((data) => {
        setChats(data.chats);
        setChatMetas(data.chatMetas);
      })
      .catch(() => {});
  };

  const handleSendImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChatId || !myProfile || !imageUrlInput.trim()) return;
    const url = imageUrlInput.trim();
    if (!isSafeImageUrl(url)) {
      setImageUrlError('Enter a valid http:// or https:// image URL.');
      return;
    }
    setImageUrlError(null);
    const created = await sendChatMessage(activeChatId, myProfile, {
      type: 'image',
      text: imageCaptionInput.trim(),
      imageUrl: url,
      replyTo,
    });
    setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
    setImageUrlInput('');
    setImageCaptionInput('');
    setImagePromptOpen(false);
    setReplyTo(null);
    void fetchChats(myProfile.uid)
      .then((data) => {
        setChats(data.chats);
        setChatMetas(data.chatMetas);
      })
      .catch(() => {});
  };

  const handleInlineAddByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myProfile) return;
    setInlineCodeFeedback(null);
    const normalized = normalizeContactCode(inlineCodeInput);
    setInlineCodeInput(normalized);
    if (!isValidContactCodeFormat(normalized)) {
      setInlineCodeFeedback('Use format CHLY-XXXX-XX.');
      return;
    }
    try {
      const found = await lookupContactByCode(normalized);
      if (!found) {
        setInlineCodeFeedback(`No user found with code ${normalized}.`);
        return;
      }
      openCodeModal('add', normalized);
      setInlineCodeInput('');
    } catch (err) {
      setInlineCodeFeedback(
        err instanceof Error ? err.message : 'Unable to verify this Contact Code right now.'
      );
    }
  };

  const handleCopyOwnCode = async () => {
    if (!myProfile) return;
    await navigator.clipboard.writeText(myProfile.contactCode);
    setCopiedOwnCode(true);
    setTimeout(() => setCopiedOwnCode(false), 1600);
  };

  const handleStartSelfChat = async () => {
    if (!myProfile) return;
    const chatId = await ensureDirectChat(myProfile, {
      uid: myProfile.uid,
      displayName: myProfile.displayName,
      photoURL: myProfile.photoURL,
      contactCode: myProfile.contactCode,
    });
    await refreshWorkspace();
    setActiveChatId(chatId);
    setNavTab('chats');
  };

  const handleOpenContactChat = async (contact: SavedContact) => {
    if (!myProfile) return;
    const chatId = await ensureDirectChat(myProfile, {
      uid: contact.contactUid,
      displayName: contact.nickname || contact.displayName,
      photoURL: contact.photoURL,
      contactCode: contact.contactCode,
    });
    await refreshWorkspace();
    setActiveChatId(chatId);
    setNavTab('chats');
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myProfile || !profileNameDraft.trim()) return;
    const trimmedPhoto = profilePhotoDraft.trim();
    if (trimmedPhoto && !isSafeImageUrl(trimmedPhoto)) {
      setProfileErrorMsg('Profile photo URL must start with http:// or https://.');
      return;
    }
    setProfileErrorMsg(null);
    const updated = await updateUserProfile(myProfile, {
      displayName: profileNameDraft.trim(),
      about: profileAboutDraft.trim(),
      photoURL: trimmedPhoto,
    });
    setMyProfile(updated);
    setProfileSavedMsg(true);
    setTimeout(() => setProfileSavedMsg(false), 1800);
  };

  const handleStartCall = async (callType: 'audio' | 'video') => {
    if (!activeChat || !myProfile || !activeChatDisplay) return;
    const call = await createCallRecord(activeChat.id, myProfile, activeChatDisplay.name, callType);
    setActiveCall(call);
  };

  if (!authReady) {
    return (
      <div className="h-screen bg-[#F0F2F5] dark:bg-[#111B21] flex flex-col items-center justify-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-[#00A884] text-white flex items-center justify-center shadow-sm">
          <MessageSquare className="w-6 h-6" />
        </div>
        <p className="text-sm font-medium text-[#54656F] dark:text-[#8696A0]">
          Loading Chatly...
        </p>
      </div>
    );
  }

  if (!myProfile) {
    return <AuthScreen onCreateProfile={handleCreateProfile} authError={authError} />;
  }

  const unreadTotal = chats.filter(isUnreadChat).length;

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#F0F2F5] dark:bg-[#111B21] flex flex-col md:flex-row">
      {/* Desktop Far-Left Navigation Rail */}
      <nav
        aria-label="Primary navigation"
        className="hidden md:flex w-[64px] shrink-0 bg-[#F0F2F5] dark:bg-[#202C33] border-r border-black/8 dark:border-white/10 flex-col items-center justify-between py-3"
      >
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => setNavTab('chats')}
            aria-label="Chats"
            title="Chats"
            className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              navTab === 'chats'
                ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-[#008069] dark:text-white'
                : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            {unreadTotal > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#00A884] text-white font-mono text-[10px] font-bold flex items-center justify-center">
                {unreadTotal}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setNavTab('contacts')}
            aria-label="Code Contacts"
            title="Code Contacts"
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              navTab === 'contacts'
                ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-[#008069] dark:text-white'
                : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <QrCode className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setNavTab('status')}
            aria-label="Status"
            title="Status"
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              navTab === 'status'
                ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-[#008069] dark:text-white'
                : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <CircleDashed className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setNavTab('calls')}
            aria-label="Calls"
            title="Calls"
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              navTab === 'calls'
                ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-[#008069] dark:text-white'
                : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Phone className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => setIsDark((d) => !d)}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={isDark ? 'Light mode' : 'Dark mode'}
            className="w-11 h-11 rounded-xl flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => setNavTab('profile')}
            aria-label="Profile and settings"
            title="Profile & Settings"
            className={`p-1 rounded-full transition-colors cursor-pointer ${
              navTab === 'profile' ? 'ring-2 ring-[#00A884]' : ''
            }`}
          >
            <Avatar src={myProfile.photoURL} name={myProfile.displayName} size="sm" />
          </button>
        </div>
      </nav>

      {/* Left Sidebar Pane */}
      <aside
        className={`${
          activeChatId ? 'hidden md:flex' : 'flex'
        } w-full md:w-[360px] lg:w-[400px] shrink-0 bg-white dark:bg-[#111B21] border-r border-black/8 dark:border-white/10 flex-col h-full min-h-0 pb-16 md:pb-0`}
      >
        {/* Left Pane Top Header */}
        <header className="h-[60px] px-4 flex items-center justify-between gap-4 shrink-0 border-b border-black/6 dark:border-white/8">
          <h1 className="text-xl font-bold tracking-tight text-[#111B21] dark:text-[#E9EDEF] whitespace-nowrap shrink-0">
            {navTab === 'chats'
              ? 'Chatly'
              : navTab === 'contacts'
                ? 'Code Contacts'
                : navTab === 'status'
                  ? 'Status'
                  : navTab === 'calls'
                    ? 'Calls'
                    : 'Profile'}
          </h1>

          <div className="flex items-center gap-1 shrink-0">
            <PWAInstallButton variant="icon" />
            <button
              type="button"
              onClick={() => openCodeModal('add')}
              aria-label="Add contact by code"
              title="Add contact by code"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <UserPlus className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setGroupModalOpen(true)}
              aria-label="New group chat"
              title="New group"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Users className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => openCodeModal('mine')}
              aria-label="Show my contact code"
              title="My Contact Code"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#00A884] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <QrCode className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* TAB: CHATS */}
        {navTab === 'chats' && (
          <>
            <div className="px-3 py-2.5 space-y-2.5 shrink-0 border-b border-black/5 dark:border-white/5">
              <div className="relative">
                <Search className="w-4 h-4 text-[#667781] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={sidebarSearch}
                  onChange={(e) => setSidebarSearch(e.target.value)}
                  placeholder="Search chats or Contact Code"
                  className="w-full min-h-[38px] pl-10 pr-3 py-1.5 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto">
                {(['all', 'unread', 'pinned', 'groups'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setChatFilter(tab)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      chatFilter === tab
                        ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-[#008069] dark:text-white'
                        : 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#8696A0] hover:text-[#111B21] dark:hover:text-[#E9EDEF]'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-black/5 dark:divide-white/5">
              {filteredChats.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                    No conversations match this view
                  </p>
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                    Add a contact using their CHLY Contact Code or start a Saved Notes thread.
                  </p>
                  <button
                    type="button"
                    onClick={() => openCodeModal('add')}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#00A884] hover:bg-[#008F72] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    Add Contact by Code
                  </button>
                </div>
              ) : (
                filteredChats.map((chat) => {
                  const display = resolveChatDisplay(chat);
                  const meta = chatMetas[chat.id];
                  const unread = isUnreadChat(chat);
                  const isActive = chat.id === activeChatId;

                  return (
                    <button
                      key={chat.id}
                      type="button"
                      onClick={() => {
                        setActiveChatId(chat.id);
                        setShowInfoDrawer(false);
                      }}
                      className={`w-full px-3.5 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#F0F2F5] dark:bg-[#2A3942]'
                          : 'hover:bg-[#F5F6F6] dark:hover:bg-[#202C33]'
                      }`}
                    >
                      <Avatar
                        src={display.photo}
                        name={display.name}
                        size="md"
                        isGroup={chat.type === 'group'}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[15px] font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                            {display.name}
                          </p>
                          <span
                            className={`font-mono text-[11px] tabular-nums shrink-0 ${
                              unread
                                ? 'text-[#00A884] font-semibold'
                                : 'text-[#667781] dark:text-[#8696A0]'
                            }`}
                          >
                            {formatListTime(chat.lastMessageAt)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate flex items-center gap-1">
                            {chat.lastMessageSenderId === uid && (
                              <CheckCheck className="w-3.5 h-3.5 text-[#53BDEB] shrink-0" />
                            )}
                            <span className="truncate">{chat.lastMessageText}</span>
                          </p>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {meta?.isPinned && (
                              <Pin className="w-3.5 h-3.5 text-[#667781] dark:text-[#8696A0]" />
                            )}
                            {unread && (
                              <span className="w-2.5 h-2.5 rounded-full bg-[#00A884]" aria-label="Unread" />
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* TAB: CODE CONTACTS */}
        {navTab === 'contacts' && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
            {/* My Contact Code Card */}
            <div className="p-4 rounded-2xl bg-[#F7F8FA] dark:bg-[#202C33] border border-black/8 dark:border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#54656F] dark:text-[#8696A0]">
                  My Chatly Contact Code
                </span>
                <button
                  type="button"
                  onClick={() => openCodeModal('mine')}
                  className="text-xs font-semibold text-[#00A884] hover:underline cursor-pointer"
                >
                  Show QR
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-lg font-bold tracking-wider text-[#111B21] dark:text-[#E9EDEF]">
                  {myProfile.contactCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyOwnCode}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#00A884] hover:bg-[#008F72] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {copiedOwnCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedOwnCode ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            {/* Quick Add by Code */}
            <form onSubmit={handleInlineAddByCode} className="space-y-2">
              <label className="block text-xs font-semibold text-[#54656F] dark:text-[#8696A0]">
                Connect via Contact Code
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={inlineCodeInput}
                  onChange={(e) => setInlineCodeInput(e.target.value.toUpperCase())}
                  placeholder="CHLY-XXXX-XX"
                  maxLength={120}
                  className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] font-mono text-xs text-[#111B21] dark:text-[#E9EDEF] outline-none border border-transparent focus:border-[#00A884]"
                />
                <button
                  type="submit"
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#00A884] hover:bg-[#008F72] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Add
                </button>
              </div>
              {inlineCodeFeedback && (
                <p className="text-xs text-red-600 dark:text-red-400">{inlineCodeFeedback}</p>
              )}
            </form>

            {/* Saved Contacts Directory */}
            <div className="space-y-2 pt-2 border-t border-black/8 dark:border-white/10">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-[#54656F] dark:text-[#8696A0]">
                  Saved Contacts ({filteredContacts.length})
                </h2>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-[#667781] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={sidebarSearch}
                  onChange={(e) => setSidebarSearch(e.target.value)}
                  placeholder="Filter saved contacts..."
                  className="w-full min-h-[36px] pl-9 pr-3 py-1.5 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-xs text-[#111B21] dark:text-[#E9EDEF] outline-none"
                />
              </div>

              {filteredContacts.length === 0 ? (
                <p className="text-xs text-[#667781] dark:text-[#8696A0] py-4 text-center">
                  No saved Code Contacts yet. Share your code or enter a friend&apos;s code above.
                </p>
              ) : (
                <div className="divide-y divide-black/5 dark:divide-white/5">
                  {filteredContacts.map((contact) => (
                    <div
                      key={contact.contactUid}
                      className="py-2.5 flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenContactChat(contact)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer hover:opacity-85"
                      >
                        <Avatar src={contact.photoURL} name={contact.nickname} size="md" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                            {contact.nickname}
                          </p>
                          <p className="font-mono text-xs text-[#00A884] truncate">
                            {contact.contactCode}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteSavedContact(myProfile.uid, contact.contactUid);
                          setContacts((prev) =>
                            prev.filter((c) => c.contactUid !== contact.contactUid)
                          );
                        }}
                        aria-label={`Remove ${contact.nickname}`}
                        className="p-2 rounded-lg text-[#667781] hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB: STATUS */}
        {navTab === 'status' && (
          <StatusView
            myProfile={myProfile}
            statuses={statuses}
            onPostStatus={async (text, bgColor) => {
              await postUserStatus(myProfile, text, bgColor);
              const updated = await fetchContactsStatuses(myProfile.uid, contacts);
              setStatuses(updated);
            }}
            onDeleteStatus={async (statusId) => {
              await deleteUserStatus(myProfile.uid, statusId);
              setStatuses((prev) => prev.filter((s) => s.id !== statusId));
            }}
          />
        )}

        {/* TAB: CALLS */}
        {navTab === 'calls' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <p className="text-xs text-[#667781] dark:text-[#8696A0]">
              Start an instant voice or video call with any of your Code Contacts.
            </p>

            {contacts.length === 0 ? (
              <div className="p-6 text-center rounded-xl bg-[#F7F8FA] dark:bg-[#202C33] space-y-3">
                <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                  Add a Code Contact first to place voice or video calls.
                </p>
                <button
                  type="button"
                  onClick={() => openCodeModal('add')}
                  className="px-4 py-2 rounded-xl bg-[#00A884] text-white text-xs font-semibold cursor-pointer"
                >
                  Add Contact by Code
                </button>
              </div>
            ) : (
              <div className="divide-y divide-black/5 dark:divide-white/5">
                {contacts.map((contact) => (
                  <div key={contact.contactUid} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <Avatar src={contact.photoURL} name={contact.nickname} size="md" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                          {contact.nickname}
                        </p>
                        <p className="font-mono text-xs text-[#667781] dark:text-[#8696A0]">
                          {contact.contactCode}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          const chatId = await ensureDirectChat(myProfile, {
                            uid: contact.contactUid,
                            displayName: contact.nickname,
                            photoURL: contact.photoURL,
                            contactCode: contact.contactCode,
                          });
                          await refreshWorkspace();
                          setActiveChatId(chatId);
                          const call = await createCallRecord(chatId, myProfile, contact.nickname, 'audio');
                          setActiveCall(call);
                        }}
                        aria-label={`Voice call ${contact.nickname}`}
                        className="w-10 h-10 rounded-full flex items-center justify-center text-[#00A884] hover:bg-[#E7FCEB] dark:hover:bg-[#005C4B]/40 cursor-pointer"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const chatId = await ensureDirectChat(myProfile, {
                            uid: contact.contactUid,
                            displayName: contact.nickname,
                            photoURL: contact.photoURL,
                            contactCode: contact.contactCode,
                          });
                          await refreshWorkspace();
                          setActiveChatId(chatId);
                          const call = await createCallRecord(chatId, myProfile, contact.nickname, 'video');
                          setActiveCall(call);
                        }}
                        aria-label={`Video call ${contact.nickname}`}
                        className="w-10 h-10 rounded-full flex items-center justify-center text-[#00A884] hover:bg-[#E7FCEB] dark:hover:bg-[#005C4B]/40 cursor-pointer"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB: PROFILE */}
        {navTab === 'profile' && (
          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            <div className="flex flex-col items-center text-center gap-3">
              <Avatar src={myProfile.photoURL} name={myProfile.displayName} size="xl" />
              <div>
                <p className="font-mono text-sm font-bold text-[#00A884]">{myProfile.contactCode}</p>
                {myProfile.email && (
                  <p className="text-xs text-[#667781] dark:text-[#8696A0] mt-0.5">
                    {myProfile.email}
                  </p>
                )}
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  value={profileNameDraft}
                  onChange={(e) => setProfileNameDraft(e.target.value)}
                  maxLength={80}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] outline-none border border-transparent focus:border-[#00A884]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                  About
                </label>
                <input
                  type="text"
                  value={profileAboutDraft}
                  onChange={(e) => setProfileAboutDraft(e.target.value)}
                  maxLength={140}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] outline-none border border-transparent focus:border-[#00A884]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                  Profile Photo URL (optional)
                </label>
                <input
                  type="text"
                  inputMode="url"
                  value={profilePhotoDraft}
                  onChange={(e) => {
                    setProfilePhotoDraft(e.target.value);
                    setProfileErrorMsg(null);
                  }}
                  placeholder="https://example.com/avatar.jpg"
                  maxLength={500}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] outline-none border border-transparent focus:border-[#00A884]"
                />
                {profileErrorMsg && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">{profileErrorMsg}</p>
                )}
              </div>

              <button
                type="submit"
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#00A884] hover:bg-[#008F72] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {profileSavedMsg ? 'Profile Saved' : 'Save Profile'}
              </button>
            </form>

            <div className="pt-4 border-t border-black/8 dark:border-white/10 space-y-2.5">
              <div className="flex justify-center">
                <PWAInstallButton />
              </div>

              <button
                type="button"
                onClick={() => setIsDark((d) => !d)}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] flex items-center justify-between cursor-pointer"
              >
                <span>Appearance</span>
                <span className="text-xs text-[#00A884] font-semibold">
                  {isDark ? 'Dark Mode' : 'Light Mode'}
                </span>
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Main Right Chat Pane */}
      <main
        className={`${
          activeChatId ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 h-full flex-col relative`}
      >
        {!activeChat || !activeChatDisplay ? (
          /* Desktop WhatsApp Web Welcome Splash */
          <div className="flex-1 bg-[#F8F9FA] dark:bg-[#222E35] flex flex-col items-center justify-center p-8 text-center">
            <div className="max-w-md w-full space-y-6">
              <img
                src="/src/assets/images/chatly_welcome_hero_1797162600995.jpg"
                alt="Chatly Contact Code Welcome"
                referrerPolicy="no-referrer"
                className="w-64 h-48 mx-auto rounded-2xl object-cover shadow-sm"
              />
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-[#111B21] dark:text-[#E9EDEF] text-balance">
                  Chatly Web
                </h2>
                <p className="text-sm text-[#54656F] dark:text-[#8696A0] leading-relaxed">
                  Send messages, formatted code snippets, voice notes, and Contact Cards in real time. Share your Contact Code to connect instantly.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-[#111B21] border border-black/8 dark:border-white/10 inline-flex flex-col items-center gap-2">
                <span className="text-xs text-[#667781] dark:text-[#8696A0]">
                  Your Contact Code
                </span>
                <span className="font-mono text-lg font-bold tracking-widest text-[#00A884]">
                  {myProfile.contactCode}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => openCodeModal('add')}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00A884] hover:bg-[#008F72] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4" />
                  Add Contact by Code
                </button>
                <button
                  type="button"
                  onClick={handleStartSelfChat}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white dark:bg-[#111B21] border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <MessageSquare className="w-4 h-4 text-[#00A884]" />
                  Saved Notes (You)
                </button>
                <PWAInstallButton />
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex h-full min-h-0">
            <div className="flex-1 flex flex-col min-w-0 h-full">
              {/* Active Chat Header */}
              <header className="h-[60px] px-3 sm:px-4 bg-[#F0F2F5] dark:bg-[#202C33] border-b border-black/8 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveChatId(null);
                      setShowInfoDrawer(false);
                    }}
                    aria-label="Back to chats"
                    className="md:hidden w-10 h-10 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowInfoDrawer((v) => !v)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <Avatar
                      src={activeChatDisplay.photo}
                      name={activeChatDisplay.name}
                      size="sm"
                      isGroup={activeChat.type === 'group'}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                        {activeChatDisplay.name}
                      </p>
                      <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                        {activeTypers.length > 0 ? (
                          <span className="text-[#00A884] font-medium">
                            {activeTypers[0].displayName} is typing...
                          </span>
                        ) : (
                          <span className="font-mono text-[11px]">
                            {activeChatDisplay.contactCode || 'Chatly Member'}
                          </span>
                        )}
                      </p>
                    </div>
                  </button>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleStartCall('video')}
                    aria-label="Video call"
                    title="Video call"
                    className="w-10 h-10 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <Video className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartCall('audio')}
                    aria-label="Voice call"
                    title="Voice call"
                    className="w-10 h-10 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInChatSearch((s) => !s)}
                    aria-label="Search messages"
                    title="Search in chat"
                    className="w-10 h-10 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <Search className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInfoDrawer((v) => !v)}
                    aria-label="Chat info"
                    title="Contact info"
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      showInfoDrawer
                        ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-[#008069] dark:text-white'
                        : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                  >
                    <Info className="w-4 h-4" />
                  </button>
                </div>
              </header>

              {/* Collapsible In-Chat Search */}
              {showInChatSearch && (
                <div className="px-4 py-2 bg-white dark:bg-[#111B21] border-b border-black/8 dark:border-white/10 flex items-center gap-2 shrink-0">
                  <Search className="w-4 h-4 text-[#667781]" />
                  <input
                    type="text"
                    value={inChatSearch}
                    onChange={(e) => setInChatSearch(e.target.value)}
                    placeholder="Search messages in this chat..."
                    autoFocus
                    className="flex-1 text-sm bg-transparent text-[#111B21] dark:text-[#E9EDEF] outline-none"
                  />
                  {inChatSearch && (
                    <button
                      type="button"
                      onClick={() => setInChatSearch('')}
                      className="text-xs text-[#667781] hover:text-[#111B21] dark:hover:text-[#E9EDEF] cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowInChatSearch(false);
                      setInChatSearch('');
                    }}
                    aria-label="Close search"
                    className="p-1 text-[#667781] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Message Feed */}
              <div className="flex-1 overflow-y-auto chatly-wallpaper py-4">
                {visibleMessages.map((msg, idx) => {
                  const prevMsg = visibleMessages[idx - 1];
                  const dateLabel = getDateLabel(msg.createdAt);
                  const prevDateLabel = prevMsg ? getDateLabel(prevMsg.createdAt) : null;
                  const showDateDivider = dateLabel !== prevDateLabel;

                  return (
                    <div key={msg.id}>
                      {showDateDivider && (
                        <div className="flex justify-center my-3">
                          <span className="px-3 py-1 rounded-lg bg-white/90 dark:bg-[#182229]/95 text-[11px] font-medium text-[#54656F] dark:text-[#8696A0] shadow-2xs">
                            {dateLabel}
                          </span>
                        </div>
                      )}
                      <MessageBubble
                        message={msg}
                        isOwn={msg.senderId === uid}
                        isGroup={activeChat.type === 'group'}
                        onReply={(m) => setReplyTo(m)}
                        onReact={async (m, emoji) => {
                          await toggleMessageReaction(activeChat.id, m, emoji, myProfile.uid);
                          await refreshActiveChat(activeChat.id);
                        }}
                        onStar={async (m) => {
                          await toggleMessageStar(activeChat.id, m, myProfile.uid);
                          await refreshActiveChat(activeChat.id);
                        }}
                        onDeleteForAll={async (m) => {
                          await deleteMessageForEveryone(activeChat.id, m, myProfile.uid);
                          await refreshActiveChat(activeChat.id);
                        }}
                        onOpenContactCode={(code) => openCodeModal('add', code)}
                        onPreviewImage={(url) => setLightboxImage(url)}
                      />
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Reply Quote Preview */}
              {replyTo && (
                <div className="px-4 py-2 bg-[#F0F2F5] dark:bg-[#202C33] border-t border-black/8 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
                  <div className="min-w-0 flex-1 rounded-lg bg-white dark:bg-[#111B21] px-3 py-1.5">
                    <p className="text-xs font-semibold text-[#00A884] truncate">
                      Replying to {replyTo.senderName}
                    </p>
                    <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                      {replyTo.text}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    aria-label="Cancel reply"
                    className="p-2 text-[#54656F] dark:text-[#AEBAC1] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Blocked Contact Banner or Composer Bar */}
              {activeChatDisplay.savedContact?.isBlocked ? (
                <div className="px-4 py-3 bg-[#F0F2F5] dark:bg-[#202C33] border-t border-black/8 dark:border-white/10 flex items-center justify-between gap-3 text-xs">
                  <span className="text-[#667781] dark:text-[#8696A0]">
                    You blocked this contact. Unblock to send messages.
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const targetUid = activeChatDisplay.savedContact!.contactUid;
                      await updateContactDetails(myProfile.uid, targetUid, { isBlocked: false });
                      setContacts((prev) =>
                        prev.map((c) =>
                          c.contactUid === targetUid ? { ...c, isBlocked: false } : c
                        )
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#00A884] text-white font-semibold cursor-pointer"
                  >
                    Unblock
                  </button>
                </div>
              ) : (
                <footer className="relative px-3 py-2.5 bg-[#F0F2F5] dark:bg-[#202C33] border-t border-black/8 dark:border-white/10 shrink-0">
                  {/* Emoji Picker Popover */}
                  {showEmojiPicker && (
                    <div className="absolute bottom-16 left-3 z-20 p-3 bg-white dark:bg-[#233138] rounded-2xl shadow-xl border border-black/10 dark:border-white/10 grid grid-cols-8 gap-1.5 w-72">
                      {COMPOSER_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => setComposerText((prev) => prev + emoji)}
                          className="w-8 h-8 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-lg cursor-pointer"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Attachment Menu Popover */}
                  {showAttachMenu && (
                    <div className="absolute bottom-16 left-12 z-20 py-2 px-1.5 bg-white dark:bg-[#233138] rounded-2xl shadow-xl border border-black/10 dark:border-white/10 w-56 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShowAttachMenu(false);
                          setSnippetModalOpen(true);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F5F6F6] dark:hover:bg-white/8 cursor-pointer"
                      >
                        <Code2 className="w-4 h-4 text-[#00A884]" />
                        Code Snippet
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAttachMenu(false);
                          setShareContactModalOpen(true);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F5F6F6] dark:hover:bg-white/8 cursor-pointer"
                      >
                        <UserCheck className="w-4 h-4 text-sky-600" />
                        Code Contact Card
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAttachMenu(false);
                          setImagePromptOpen(true);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F5F6F6] dark:hover:bg-white/8 cursor-pointer"
                      >
                        <ImageIcon className="w-4 h-4 text-amber-600" />
                        Photo by URL
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleSendText} className="flex items-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowEmojiPicker((s) => !s);
                        setShowAttachMenu(false);
                      }}
                      aria-label="Emoji picker"
                      className="w-10 h-10 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
                    >
                      <Smile className="w-5 h-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowAttachMenu((s) => !s);
                        setShowEmojiPicker(false);
                      }}
                      aria-label="Attach"
                      className="w-10 h-10 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
                    >
                      <Paperclip className="w-5 h-5" />
                    </button>

                    {isRecordingVoice ? (
                      <div className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-white dark:bg-[#2A3942] flex items-center justify-between">
                        <span className="text-sm font-medium text-red-600 dark:text-red-400">
                          Recording voice note...
                        </span>
                        <span className="font-mono text-sm text-[#111B21] dark:text-[#E9EDEF] tabular-nums">
                          {Math.floor(voiceSeconds / 60)}:
                          {(voiceSeconds % 60).toString().padStart(2, '0')}
                        </span>
                      </div>
                    ) : (
                      <textarea
                        value={composerText}
                        onChange={(e) => handleComposerChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSendText();
                          }
                        }}
                        rows={1}
                        maxLength={4000}
                        placeholder="Type a message (use `code` or Attach for snippets)"
                        className="flex-1 min-h-[42px] max-h-32 px-4 py-2.5 rounded-xl bg-white dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] dark:placeholder:text-[#8696A0] outline-none resize-none"
                      />
                    )}

                    {composerText.trim() ? (
                      <button
                        type="submit"
                        aria-label="Send message"
                        className="w-10 h-10 rounded-full bg-[#00A884] hover:bg-[#008F72] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleToggleVoiceRecord}
                        aria-label={isRecordingVoice ? 'Stop and send voice note' : 'Record voice note'}
                        className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                          isRecordingVoice
                            ? 'bg-red-600 hover:bg-red-700 text-white'
                            : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
                        }`}
                      >
                        {isRecordingVoice ? <Square className="w-4 h-4" /> : <Mic className="w-5 h-5" />}
                      </button>
                    )}
                  </form>
                </footer>
              )}
            </div>

            {/* Right Info Drawer */}
            <ChatInfoDrawer
              isOpen={showInfoDrawer}
              chat={activeChat}
              displayName={activeChatDisplay.name}
              photoURL={activeChatDisplay.photo}
              contactCode={activeChatDisplay.contactCode}
              about={activeChatDisplay.about}
              savedContact={activeChatDisplay.savedContact}
              chatMeta={chatMetas[activeChat.id]}
              members={chatMembers}
              messages={messages}
              onClose={() => setShowInfoDrawer(false)}
              onUpdateNickname={async (contactUid, nickname) => {
                await updateContactDetails(myProfile.uid, contactUid, { nickname });
                setContacts((prev) =>
                  prev.map((c) => (c.contactUid === contactUid ? { ...c, nickname } : c))
                );
              }}
              onTogglePin={async () => {
                const curr = chatMetas[activeChat.id]?.isPinned ?? false;
                await upsertChatMeta(myProfile.uid, activeChat.id, { isPinned: !curr });
                setChatMetas((prev) => ({
                  ...prev,
                  [activeChat.id]: {
                    chatId: activeChat.id,
                    isPinned: !curr,
                    isMuted: prev[activeChat.id]?.isMuted ?? false,
                    isArchived: prev[activeChat.id]?.isArchived ?? false,
                    lastReadAt: prev[activeChat.id]?.lastReadAt ?? Date.now(),
                    updatedAt: Date.now(),
                  },
                }));
              }}
              onToggleMute={async () => {
                const curr = chatMetas[activeChat.id]?.isMuted ?? false;
                await upsertChatMeta(myProfile.uid, activeChat.id, { isMuted: !curr });
                setChatMetas((prev) => ({
                  ...prev,
                  [activeChat.id]: {
                    chatId: activeChat.id,
                    isPinned: prev[activeChat.id]?.isPinned ?? false,
                    isMuted: !curr,
                    isArchived: prev[activeChat.id]?.isArchived ?? false,
                    lastReadAt: prev[activeChat.id]?.lastReadAt ?? Date.now(),
                    updatedAt: Date.now(),
                  },
                }));
              }}
              onToggleBlock={async (contactUid, blocked) => {
                await updateContactDetails(myProfile.uid, contactUid, { isBlocked: blocked });
                setContacts((prev) =>
                  prev.map((c) =>
                    c.contactUid === contactUid ? { ...c, isBlocked: blocked } : c
                  )
                );
              }}
            />
          </div>
        )}
      </main>

      {/* Mobile Bottom Tab Bar (only visible on mobile when no chat is open) */}
      {!activeChatId && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 dark:bg-[#202C33]/95 backdrop-blur-md border-t border-black/8 dark:border-white/10 grid grid-cols-5 items-center"
        >
          {(
            [
              { id: 'chats', label: 'Chats', Icon: MessageSquare },
              { id: 'contacts', label: 'Codes', Icon: QrCode },
              { id: 'status', label: 'Status', Icon: CircleDashed },
              { id: 'calls', label: 'Calls', Icon: Phone },
              { id: 'profile', label: 'Profile', Icon: Users },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setNavTab(id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                navTab === id
                  ? 'text-[#00A884] font-semibold'
                  : 'text-[#54656F] dark:text-[#8696A0]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] tracking-tight">{label}</span>
            </button>
          ))}
        </nav>
      )}

      {/* Modals */}
      {codeModalOpen && (
        <ContactCodeModal
          isOpen={codeModalOpen}
          initialTab={codeModalTab}
          initialCode={codeModalPrefill}
          myProfile={myProfile}
          onClose={() => setCodeModalOpen(false)}
          onChatStarted={async (chatId) => {
            await refreshWorkspace();
            setActiveChatId(chatId);
            setNavTab('chats');
          }}
          onProfileCodeUpdated={(newCode) =>
            setMyProfile((prev) => (prev ? { ...prev, contactCode: newCode } : prev))
          }
        />
      )}

      {groupModalOpen && (
        <NewGroupModal
          isOpen={groupModalOpen}
          myProfile={myProfile}
          contacts={contacts}
          onClose={() => setGroupModalOpen(false)}
          onGroupCreated={async (chatId) => {
            await refreshWorkspace();
            setActiveChatId(chatId);
            setNavTab('chats');
          }}
        />
      )}

      {snippetModalOpen && (
        <CodeSnippetModal
          isOpen={snippetModalOpen}
          onClose={() => setSnippetModalOpen(false)}
          onSendCode={async (language, code) => {
            if (!activeChatId) return;
            const created = await sendChatMessage(activeChatId, myProfile, {
              type: 'code',
              text: code,
              codeLanguage: language,
              replyTo,
            });
            setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
            setReplyTo(null);
            void fetchChats(myProfile.uid)
              .then((data) => {
                setChats(data.chats);
                setChatMetas(data.chatMetas);
              })
              .catch(() => {});
          }}
        />
      )}

      {shareContactModalOpen && (
        <ShareContactModal
          isOpen={shareContactModalOpen}
          myProfile={myProfile}
          contacts={contacts}
          onClose={() => setShareContactModalOpen(false)}
          onShare={async (code, name) => {
            if (!activeChatId) return;
            const created = await sendChatMessage(activeChatId, myProfile, {
              type: 'contact',
              text: `Contact Card: ${name} (${code})`,
              sharedContactCode: code,
              sharedContactName: name,
              replyTo,
            });
            setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
            setReplyTo(null);
            void fetchChats(myProfile.uid)
              .then((data) => {
                setChats(data.chats);
                setChatMetas(data.chatMetas);
              })
              .catch(() => {});
          }}
        />
      )}

      {/* Image URL Modal */}
      {imagePromptOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#202C33] rounded-2xl shadow-xl border border-black/10 dark:border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                Share Photo by URL
              </h3>
              <button
                type="button"
                onClick={() => {
                  setImagePromptOpen(false);
                  setImageUrlError(null);
                }}
                className="p-1.5 text-[#667781] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSendImage} className="space-y-3">
              <input
                type="url"
                required
                value={imageUrlInput}
                onChange={(e) => {
                  setImageUrlInput(e.target.value);
                  setImageUrlError(null);
                }}
                placeholder="https://example.com/photo.jpg"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-sm text-[#111B21] dark:text-[#E9EDEF] outline-none"
              />
              {imageUrlError && (
                <p className="text-xs text-red-600 dark:text-red-400">{imageUrlError}</p>
              )}
              <input
                type="text"
                value={imageCaptionInput}
                onChange={(e) => setImageCaptionInput(e.target.value)}
                placeholder="Add a caption (optional)"
                maxLength={300}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-sm text-[#111B21] dark:text-[#E9EDEF] outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setImagePromptOpen(false);
                    setImageUrlError(null);
                  }}
                  className="px-4 py-2 rounded-xl text-sm text-[#667781] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#00A884] text-white text-sm font-semibold cursor-pointer"
                >
                  Send Photo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Image Lightbox */}
      {lightboxImage && isSafeImageUrl(lightboxImage) && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-6 cursor-pointer"
        >
          <img
            src={lightboxImage}
            alt="Full preview"
            referrerPolicy="no-referrer"
            className="max-w-full max-h-full rounded-xl object-contain"
          />
        </div>
      )}

      {/* Live Call Overlay */}
      <CallOverlay
        call={activeCall}
        myUid={myProfile.uid}
        peerPhoto={activeChatDisplay?.photo}
        peerCode={activeChatDisplay?.contactCode}
        onAnswer={async (call) => {
          const updated = await updateCallRecord(call.chatId, call.id, 'connected', 0);
          setActiveCall(updated);
        }}
        onEnd={async (call, durationSec) => {
          await updateCallRecord(
            call.chatId,
            call.id,
            call.status === 'ringing' ? 'missed' : 'ended',
            durationSec
          );
          setActiveCall(null);
        }}
      />
      <OfflineIndicator />
    </div>
  );
}
