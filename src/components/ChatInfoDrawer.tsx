import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Ban,
  Bell,
  BellOff,
  Check,
  Code2,
  Copy,
  Edit3,
  Pin,
  Star,
  X,
} from 'lucide-react';
import type { ChatMember, ChatMessage, ChatMeta, ChatRoom, SavedContact } from '../types/chatly';
import { Avatar } from './Avatar';

interface ChatInfoDrawerProps {
  isOpen: boolean;
  chat: ChatRoom;
  displayName: string;
  photoURL: string;
  contactCode?: string;
  about?: string;
  savedContact?: SavedContact;
  chatMeta?: ChatMeta;
  members: ChatMember[];
  messages: ChatMessage[];
  onClose: () => void;
  onUpdateNickname: (contactUid: string, nickname: string) => Promise<void>;
  onTogglePin: () => Promise<void>;
  onToggleMute: () => Promise<void>;
  onToggleBlock: (contactUid: string, blocked: boolean) => Promise<void>;
}

export function ChatInfoDrawer({
  isOpen,
  chat,
  displayName,
  photoURL,
  contactCode,
  about,
  savedContact,
  chatMeta,
  members,
  messages,
  onClose,
  onUpdateNickname,
  onTogglePin,
  onToggleMute,
  onToggleBlock,
}: ChatInfoDrawerProps) {
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState(displayName);
  const [copiedCode, setCopiedCode] = useState(false);
  const [mediaTab, setMediaTab] = useState<'code' | 'starred'>('code');

  if (!isOpen) return null;

  const codeMessages = messages.filter((m) => m.type === 'code' && !m.deletedForAll);
  const starredMessages = messages.filter((m) => m.isStarred && !m.deletedForAll);

  const handleSaveName = async () => {
    if (!savedContact || !draftName.trim()) return;
    await onUpdateNickname(savedContact.contactUid, draftName.trim());
    setIsEditingName(false);
  };

  const handleCopyCode = async () => {
    if (!contactCode) return;
    await navigator.clipboard.writeText(contactCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1600);
  };

  return (
    <aside className="w-full sm:w-80 lg:w-[340px] shrink-0 bg-white dark:bg-[#111B21] border-l border-black/8 dark:border-white/10 flex flex-col h-full overflow-y-auto">
      {/* Header */}
      <div className="h-[60px] px-4 flex items-center gap-3 border-b border-black/8 dark:border-white/10 shrink-0 bg-[#F0F2F5] dark:bg-[#202C33]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close info"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
        <h3 className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
          {chat.type === 'group' ? 'Group info' : 'Contact info'}
        </h3>
      </div>

      {/* Identity Section */}
      <div className="p-6 flex flex-col items-center text-center border-b border-black/6 dark:border-white/8">
        <Avatar src={photoURL} name={displayName} size="xl" isGroup={chat.type === 'group'} />

        {isEditingName && savedContact ? (
          <div className="mt-4 flex items-center gap-1.5 w-full">
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              maxLength={80}
              className="flex-1 px-3 py-1.5 rounded-lg bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] outline-none border border-[#00A884]"
            />
            <button
              type="button"
              onClick={handleSaveName}
              className="p-2 rounded-lg bg-[#00A884] text-white cursor-pointer"
            >
              <Check className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="mt-4 flex items-center justify-center gap-2">
            <h4 className="text-lg font-bold text-[#111B21] dark:text-[#E9EDEF]">
              {displayName}
            </h4>
            {savedContact && (
              <button
                type="button"
                onClick={() => {
                  setDraftName(savedContact.nickname);
                  setIsEditingName(true);
                }}
                aria-label="Edit nickname"
                className="p-1 text-[#667781] hover:text-[#00A884] cursor-pointer"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {contactCode && (
          <div className="mt-2 flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-[#00A884]">
              {contactCode}
            </span>
            <button
              type="button"
              onClick={handleCopyCode}
              aria-label="Copy contact code"
              className="text-[#667781] hover:text-[#111B21] dark:hover:text-[#E9EDEF] cursor-pointer"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-[#00A884]" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}

        {about && (
          <p className="mt-2 text-xs text-[#667781] dark:text-[#8696A0] max-w-xs">
            {about}
          </p>
        )}

        {contactCode && chat.type === 'direct' && (
          <div className="mt-4 p-2.5 bg-white rounded-xl border border-black/8">
            <QRCodeSVG value={`chatly:code:${contactCode}`} size={96} level="M" />
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="py-2 border-b border-black/6 dark:border-white/8">
        <button
          type="button"
          onClick={onTogglePin}
          className="w-full px-5 py-3 flex items-center justify-between hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] text-sm cursor-pointer transition-colors"
        >
          <span className="flex items-center gap-3 text-[#111B21] dark:text-[#E9EDEF]">
            <Pin className="w-4 h-4 text-[#667781]" />
            {chatMeta?.isPinned ? 'Unpin chat' : 'Pin chat'}
          </span>
          <span className="text-xs text-[#00A884] font-medium">
            {chatMeta?.isPinned ? 'Pinned' : 'Off'}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          className="w-full px-5 py-3 flex items-center justify-between hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] text-sm cursor-pointer transition-colors"
        >
          <span className="flex items-center gap-3 text-[#111B21] dark:text-[#E9EDEF]">
            {chatMeta?.isMuted ? (
              <BellOff className="w-4 h-4 text-[#667781]" />
            ) : (
              <Bell className="w-4 h-4 text-[#667781]" />
            )}
            Mute notifications
          </span>
          <span className="text-xs text-[#667781] dark:text-[#8696A0]">
            {chatMeta?.isMuted ? 'Muted' : 'On'}
          </span>
        </button>

        {savedContact && (
          <button
            type="button"
            onClick={() => onToggleBlock(savedContact.contactUid, !savedContact.isBlocked)}
            className="w-full px-5 py-3 flex items-center gap-3 hover:bg-red-50 dark:hover:bg-red-950/30 text-sm text-red-600 dark:text-red-400 cursor-pointer transition-colors"
          >
            <Ban className="w-4 h-4" />
            {savedContact.isBlocked ? 'Unblock contact' : 'Block contact'}
          </button>
        )}
      </div>

      {/* Group Participants */}
      {chat.type === 'group' && (
        <div className="p-4 border-b border-black/6 dark:border-white/8">
          <p className="text-xs font-semibold text-[#54656F] dark:text-[#8696A0] mb-3">
            {members.length} participants
          </p>
          <div className="space-y-2.5">
            {members.map((m) => (
              <div key={m.uid} className="flex items-center gap-2.5">
                <Avatar src={m.photoURL} name={m.displayName} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                    {m.displayName}
                  </p>
                  <p className="font-mono text-[11px] text-[#667781] dark:text-[#8696A0]">
                    {m.contactCode}
                  </p>
                </div>
                {m.role === 'admin' && (
                  <span className="text-[11px] font-medium text-[#00A884]">Admin</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Shared Code & Starred */}
      <div className="p-4 space-y-3">
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#F0F2F5] dark:bg-[#202C33] rounded-lg">
          <button
            type="button"
            onClick={() => setMediaTab('code')}
            className={`py-1.5 px-2 text-xs font-medium rounded-md flex items-center justify-center gap-1.5 cursor-pointer ${
              mediaTab === 'code'
                ? 'bg-white dark:bg-[#111B21] text-[#111B21] dark:text-[#E9EDEF] shadow-2xs'
                : 'text-[#667781] dark:text-[#8696A0]'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            Code ({codeMessages.length})
          </button>
          <button
            type="button"
            onClick={() => setMediaTab('starred')}
            className={`py-1.5 px-2 text-xs font-medium rounded-md flex items-center justify-center gap-1.5 cursor-pointer ${
              mediaTab === 'starred'
                ? 'bg-white dark:bg-[#111B21] text-[#111B21] dark:text-[#E9EDEF] shadow-2xs'
                : 'text-[#667781] dark:text-[#8696A0]'
            }`}
          >
            <Star className="w-3.5 h-3.5" />
            Starred ({starredMessages.length})
          </button>
        </div>

        <div className="space-y-2">
          {mediaTab === 'code' ? (
            codeMessages.length === 0 ? (
              <p className="text-xs text-[#667781] dark:text-[#8696A0] py-2">
                No code snippets shared in this chat yet.
              </p>
            ) : (
              codeMessages.slice(-5).map((m) => (
                <div key={m.id} className="p-2.5 rounded-lg bg-[#0F172A] text-[#E2E8F0] text-xs font-mono">
                  <div className="text-[10px] text-slate-400 mb-1">{m.codeLanguage || 'code'}</div>
                  <div className="truncate">{m.text}</div>
                </div>
              ))
            )
          ) : starredMessages.length === 0 ? (
            <p className="text-xs text-[#667781] dark:text-[#8696A0] py-2">
              Star any message to keep it handy here.
            </p>
          ) : (
            starredMessages.slice(-5).map((m) => (
              <div key={m.id} className="p-2.5 rounded-lg bg-[#F7F8FA] dark:bg-[#202C33] text-xs">
                <p className="font-semibold text-[#00A884] mb-0.5">{m.senderName}</p>
                <p className="text-[#111B21] dark:text-[#E9EDEF] line-clamp-2">{m.text}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </aside>
  );
}
