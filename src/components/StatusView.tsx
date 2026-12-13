import { useState } from 'react';
import { Plus, Send, Trash2 } from 'lucide-react';
import type { UserProfile, UserStatus } from '../types/chatly';
import { Avatar } from './Avatar';

interface StatusViewProps {
  myProfile: UserProfile;
  statuses: UserStatus[];
  onPostStatus: (text: string, bgColor: string) => Promise<void>;
  onDeleteStatus: (statusId: string) => Promise<void>;
}

const STATUS_COLORS = [
  '#00A884',
  '#075E54',
  '#1E293B',
  '#0284C7',
  '#B45309',
  '#BE185D',
];

function formatRelativeTime(status: UserStatus): string {
  const date = status.createdAt?.toDate ? status.createdAt.toDate() : new Date();
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function StatusView({
  myProfile,
  statuses,
  onPostStatus,
  onDeleteStatus,
}: StatusViewProps) {
  const [isComposing, setIsComposing] = useState(false);
  const [text, setText] = useState('');
  const [bgColor, setBgColor] = useState(STATUS_COLORS[0]);
  const [isPosting, setIsPosting] = useState(false);
  const [activeStatus, setActiveStatus] = useState<UserStatus | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setIsPosting(true);
    try {
      await onPostStatus(text.trim(), bgColor);
      setText('');
      setIsComposing(false);
    } finally {
      setIsPosting(false);
    }
  };

  const myStatuses = statuses.filter((s) => s.authorId === myProfile.uid);
  const contactStatuses = statuses.filter((s) => s.authorId !== myProfile.uid);

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-5">
      {/* My Status Card */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Avatar
              src={myProfile.photoURL}
              name={myProfile.displayName}
              size="md"
              hasStatusRing={myStatuses.length > 0}
            />
            <div>
              <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                My status
              </p>
              <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                {myStatuses.length > 0
                  ? `${myStatuses.length} update${myStatuses.length > 1 ? 's' : ''} shared`
                  : 'Share an update with your Code Contacts'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsComposing((v) => !v)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#00A884] hover:bg-[#008F72] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            New Status
          </button>
        </div>

        {isComposing && (
          <form
            onSubmit={handleSubmit}
            className="p-3.5 rounded-xl bg-[#F7F8FA] dark:bg-[#202C33] border border-black/8 dark:border-white/10 space-y-3"
          >
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              maxLength={300}
              placeholder="Write a status update for your contacts..."
              style={{ backgroundColor: bgColor }}
              className="w-full p-3.5 rounded-xl text-white placeholder:text-white/75 text-sm font-medium outline-none resize-none"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {STATUS_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setBgColor(c)}
                    aria-label={`Select color ${c}`}
                    style={{ backgroundColor: c }}
                    className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                      bgColor === c ? 'ring-2 ring-offset-2 ring-[#00A884] scale-110' : ''
                    }`}
                  />
                ))}
              </div>
              <button
                type="submit"
                disabled={isPosting || !text.trim()}
                className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[#00A884] hover:bg-[#008F72] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {isPosting ? 'Posting' : 'Post'}
              </button>
            </div>
          </form>
        )}

        {myStatuses.map((st) => (
          <div
            key={st.id}
            className="flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] transition-colors"
          >
            <button
              type="button"
              onClick={() => setActiveStatus(st)}
              className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
            >
              <div
                style={{ backgroundColor: st.bgColor }}
                className="w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-semibold shrink-0"
              >
                {st.text.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                  {st.text}
                </p>
                <p className="font-mono text-[11px] text-[#667781] dark:text-[#8696A0]">
                  {formatRelativeTime(st)}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => onDeleteStatus(st.id)}
              aria-label="Delete status"
              className="p-2 rounded-lg text-[#667781] hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Contact Statuses */}
      <div className="pt-3 border-t border-black/8 dark:border-white/10 space-y-2">
        <h3 className="text-xs font-semibold text-[#54656F] dark:text-[#8696A0]">
          Recent contact updates
        </h3>
        {contactStatuses.length === 0 ? (
          <p className="text-xs text-[#667781] dark:text-[#8696A0] py-3">
            When contacts you have added post status updates, they appear here.
          </p>
        ) : (
          contactStatuses.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setActiveStatus(st)}
              className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] text-left transition-colors cursor-pointer"
            >
              <Avatar name={st.authorName} size="md" hasStatusRing />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                  {st.authorName}
                </p>
                <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                  {st.text} · <span className="font-mono">{formatRelativeTime(st)}</span>
                </p>
              </div>
            </button>
          ))
        )}
      </div>

      {/* Fullscreen Status Viewer Modal */}
      {activeStatus && (
        <div
          onClick={() => setActiveStatus(null)}
          style={{ backgroundColor: activeStatus.bgColor }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center p-8 text-white cursor-pointer"
        >
          <div className="max-w-lg w-full text-center space-y-6">
            <div className="space-y-1">
              <p className="text-sm font-semibold">{activeStatus.authorName}</p>
              <p className="font-mono text-xs text-white/80">
                {activeStatus.authorCode} · {formatRelativeTime(activeStatus)}
              </p>
            </div>
            <p className="text-2xl sm:text-3xl font-bold leading-snug text-balance">
              {activeStatus.text}
            </p>
            <p className="text-xs text-white/75 pt-4">Tap anywhere to close</p>
          </div>
        </div>
      )}
    </div>
  );
}
