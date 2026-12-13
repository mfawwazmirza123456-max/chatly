import { useState } from 'react';
import {
  Check,
  CheckCheck,
  Copy,
  Pause,
  Play,
  Reply,
  Smile,
  Star,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { ChatMessage } from '../types/chatly';
import { isSafeImageUrl } from '../services/chatlyService';
import { Avatar } from './Avatar';

interface MessageBubbleProps {
  message: ChatMessage;
  isOwn: boolean;
  isGroup: boolean;
  onReply: (message: ChatMessage) => void;
  onReact: (message: ChatMessage, emoji: string) => void;
  onStar: (message: ChatMessage) => void;
  onDeleteForAll: (message: ChatMessage) => void;
  onOpenContactCode: (code: string) => void;
  onPreviewImage: (url: string) => void;
}

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '🔥', '🎉'];

function formatTime(msg: ChatMessage): string {
  const date = new Date(msg.createdAt || Date.now());
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function renderFormattedText(text: string) {
  // Split fenced code blocks ```lang\n...\n```
  const segments = text.split(/(```[\s\S]*?```)/g);
  return segments.map((seg, idx) => {
    if (seg.startsWith('```') && seg.endsWith('```')) {
      const inner = seg.slice(3, -3).replace(/^\n/, '');
      const firstNewline = inner.indexOf('\n');
      const lang = firstNewline > 0 && firstNewline < 20 ? inner.slice(0, firstNewline).trim() : 'code';
      const codeBody = firstNewline > 0 && firstNewline < 20 ? inner.slice(firstNewline + 1) : inner;
      return (
        <div
          key={idx}
          className="my-1.5 rounded-lg bg-[#0F172A] text-[#E2E8F0] overflow-hidden border border-black/15"
        >
          <div className="px-2.5 py-1 bg-black/25 text-[11px] font-mono text-slate-400">
            {lang}
          </div>
          <pre className="p-2.5 text-xs font-mono overflow-x-auto leading-relaxed">
            <code>{codeBody}</code>
          </pre>
        </div>
      );
    }

    // Inline code `...`
    const inlineParts = seg.split(/(`[^`]+`)/g);
    return (
      <span key={idx} className="whitespace-pre-wrap break-words">
        {inlineParts.map((part, pIdx) => {
          if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
            return (
              <code
                key={pIdx}
                className="px-1.5 py-0.5 mx-0.5 rounded bg-black/8 dark:bg-white/10 font-mono text-[12px]"
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          return part;
        })}
      </span>
    );
  });
}

export function MessageBubble({
  message,
  isOwn,
  isGroup,
  onReply,
  onReact,
  onStar,
  onDeleteForAll,
  onOpenContactCode,
  onPreviewImage,
}: MessageBubbleProps) {
  const [showReactions, setShowReactions] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isPlayingVoice, setIsPlayingVoice] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  if (message.type === 'system') {
    return (
      <div className="flex justify-center my-2 px-4">
        <div className="max-w-md px-3.5 py-1.5 rounded-lg bg-white/85 dark:bg-[#182229]/90 text-[#54656F] dark:text-[#8696A0] text-xs text-center shadow-2xs">
          {message.text}
        </div>
      </div>
    );
  }

  const reactionCounts = message.reactions.reduce<Record<string, number>>((acc, item) => {
    const emoji = item.split(':').slice(1).join(':') || item;
    acc[emoji] = (acc[emoji] || 0) + 1;
    return acc;
  }, {});

  const handleCopyCode = async () => {
    await navigator.clipboard.writeText(message.text);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1600);
  };

  const handlePlayVoice = () => {
    if (isPlayingVoice) {
      setIsPlayingVoice(false);
      return;
    }
    setIsPlayingVoice(true);
    const ms = Math.max(1200, (message.voiceDurationSec || 2) * 1000);
    setTimeout(() => setIsPlayingVoice(false), ms);
  };

  return (
    <div
      className={`group flex flex-col mb-1.5 px-3 sm:px-6 ${
        isOwn ? 'items-end' : 'items-start'
      }`}
    >
      <div className={`relative max-w-[85%] sm:max-w-[68%] flex items-end gap-1.5 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}>
        {/* Message Card */}
        <div
          className={`relative rounded-xl px-3 py-2 shadow-2xs text-sm ${
            isOwn
              ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-[#111B21] dark:text-[#E9EDEF] rounded-tr-xs'
              : 'bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] rounded-tl-xs'
          }`}
        >
          {/* Sender name in groups */}
          {!isOwn && isGroup && (
            <p className="text-xs font-semibold text-[#00A884] mb-0.5 truncate">
              {message.senderName}
            </p>
          )}

          {/* Reply quote block */}
          {message.replyToId && !message.deletedForAll && (
            <div className="mb-1.5 rounded-lg bg-black/6 dark:bg-white/8 px-2.5 py-1.5 text-xs">
              <p className="font-semibold text-[#008069] dark:text-[#00A884] truncate">
                {message.replyToSender || 'Message'}
              </p>
              <p className="text-[#54656F] dark:text-[#AEBAC1] truncate">
                {message.replyToText}
              </p>
            </div>
          )}

          {message.deletedForAll ? (
            <p className="italic text-[#667781] dark:text-[#8696A0] text-xs py-0.5">
              This message was deleted
            </p>
          ) : (
            <>
              {/* Image message */}
              {message.type === 'image' && message.imageUrl && (
                <div className="mb-1.5">
                  {!imgFailed && isSafeImageUrl(message.imageUrl) ? (
                    <button
                      type="button"
                      onClick={() => onPreviewImage(message.imageUrl)}
                      className="block rounded-lg overflow-hidden cursor-pointer"
                    >
                      <img
                        src={message.imageUrl}
                        alt={message.text || 'Shared photo'}
                        referrerPolicy="no-referrer"
                        onError={() => setImgFailed(true)}
                        className="max-h-72 w-auto object-cover rounded-lg"
                      />
                    </button>
                  ) : (
                    <div className="px-3 py-2 rounded-lg bg-black/5 dark:bg-white/5 text-xs text-[#667781] dark:text-[#8696A0]">
                      Image unavailable
                    </div>
                  )}
                </div>
              )}

              {/* Code snippet message */}
              {message.type === 'code' && (
                <div className="my-1 rounded-lg bg-[#0F172A] text-[#E2E8F0] overflow-hidden border border-black/20 min-w-[240px]">
                  <div className="flex items-center justify-between px-3 py-1.5 bg-black/30">
                    <span className="font-mono text-[11px] text-slate-300">
                      {message.codeLanguage || 'code'}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                    >
                      {copiedCode ? <Check className="w-3 h-3 text-[#00A884]" /> : <Copy className="w-3 h-3" />}
                      {copiedCode ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="p-3 text-xs font-mono overflow-x-auto leading-relaxed max-h-80">
                    <code>{message.text}</code>
                  </pre>
                </div>
              )}

              {/* Contact Card message */}
              {message.type === 'contact' && (
                <div className="my-1 rounded-xl bg-black/5 dark:bg-white/6 p-3 min-w-[230px] space-y-2.5">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={message.sharedContactName || 'Contact'} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate">
                        {message.sharedContactName || 'Chatly Contact'}
                      </p>
                      <p className="font-mono text-xs text-[#008069] dark:text-[#00A884]">
                        {message.sharedContactCode}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenContactCode(message.sharedContactCode)}
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-lg bg-[#00A884] hover:bg-[#008F72] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Add / Message Contact
                  </button>
                </div>
              )}

              {/* Voice Note message */}
              {message.type === 'voice' && (
                <div className="flex items-center gap-3 py-1 min-w-[210px]">
                  <button
                    type="button"
                    onClick={handlePlayVoice}
                    aria-label={isPlayingVoice ? 'Pause voice note' : 'Play voice note'}
                    className="w-9 h-9 rounded-full bg-[#00A884] text-white flex items-center justify-center shrink-0 cursor-pointer hover:bg-[#008F72] transition-colors"
                  >
                    {isPlayingVoice ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                  </button>
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center gap-0.5 h-5">
                      {[35, 70, 55, 90, 45, 80, 60, 95, 50, 75, 40, 65, 85, 50, 70, 45].map((h, i) => (
                        <span
                          key={i}
                          style={{ height: `${h}%` }}
                          className={`w-1 rounded-full transition-colors ${
                            isPlayingVoice
                              ? 'bg-[#00A884]'
                              : 'bg-[#667781]/50 dark:bg-[#8696A0]/50'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="font-mono text-[11px] text-[#667781] dark:text-[#AEBAC1] tabular-nums">
                      {formatDuration(message.voiceDurationSec || 3)}
                    </p>
                  </div>
                </div>
              )}

              {/* Text content (for text & image captions) */}
              {(message.type === 'text' || (message.type === 'image' && message.text)) && (
                <div className="text-[14.2px] leading-[1.45]">
                  {renderFormattedText(message.text)}
                </div>
              )}
            </>
          )}

          {/* Footer: Star + Timestamp + Checkmarks */}
          <div className="flex items-center justify-end gap-1.5 mt-1 select-none">
            {message.isStarred && !message.deletedForAll && (
              <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
            )}
            <span className="font-mono text-[11px] text-[#667781] dark:text-[#AEBAC1] tabular-nums">
              {formatTime(message)}
            </span>
            {isOwn && !message.deletedForAll && (
              <CheckCheck className="w-3.5 h-3.5 text-[#53BDEB]" aria-label="Read" />
            )}
          </div>
        </div>

        {/* Hover Actions Bar */}
        {!message.deletedForAll && (
          <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 bg-white dark:bg-[#202C33] rounded-lg shadow-sm border border-black/8 dark:border-white/10 p-0.5">
            <button
              type="button"
              onClick={() => setShowReactions((s) => !s)}
              aria-label="React"
              className="w-7 h-7 rounded-md flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <Smile className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onReply(message)}
              aria-label="Reply"
              className="w-7 h-7 rounded-md flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <Reply className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onStar(message)}
              aria-label={message.isStarred ? 'Unstar message' : 'Star message'}
              className="w-7 h-7 rounded-md flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <Star className={`w-3.5 h-3.5 ${message.isStarred ? 'text-amber-500 fill-amber-500' : ''}`} />
            </button>
            {isOwn && (
              <button
                type="button"
                onClick={() => onDeleteForAll(message)}
                aria-label="Delete for everyone"
                className="w-7 h-7 rounded-md flex items-center justify-center text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Quick Emoji Reaction Picker */}
      {showReactions && (
        <div className="mt-1 flex items-center gap-1 bg-white dark:bg-[#202C33] px-2 py-1 rounded-full shadow-md border border-black/10 dark:border-white/10">
          {QUICK_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                onReact(message, emoji);
                setShowReactions(false);
              }}
              className="w-7 h-7 rounded-full hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-base cursor-pointer transition-transform hover:scale-110"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* Displayed Reactions */}
      {Object.keys(reactionCounts).length > 0 && !message.deletedForAll && (
        <div className="mt-1 flex items-center gap-1 bg-white dark:bg-[#202C33] px-2 py-0.5 rounded-full shadow-xs border border-black/8 dark:border-white/10 text-xs">
          {Object.entries(reactionCounts).map(([emoji, count]) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onReact(message, emoji)}
              className="inline-flex items-center gap-0.5 cursor-pointer"
            >
              <span>{emoji}</span>
              {count > 1 && <span className="font-mono text-[10px] text-[#667781]">{count}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
