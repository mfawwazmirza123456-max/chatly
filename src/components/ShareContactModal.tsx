import { Send, UserCheck, X } from 'lucide-react';
import type { SavedContact, UserProfile } from '../types/chatly';
import { Avatar } from './Avatar';

interface ShareContactModalProps {
  isOpen: boolean;
  myProfile: UserProfile;
  contacts: SavedContact[];
  onClose: () => void;
  onShare: (code: string, name: string) => Promise<void>;
}

export function ShareContactModal({
  isOpen,
  myProfile,
  contacts,
  onClose,
  onShare,
}: ShareContactModalProps) {
  if (!isOpen) return null;

  const handleSelect = async (code: string, name: string) => {
    await onShare(code, name);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share Code Contact"
        className="w-full max-w-md bg-white dark:bg-[#202C33] rounded-2xl shadow-xl border border-black/10 dark:border-white/10 overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/8 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <UserCheck className="w-5 h-5 text-[#00A884]" />
            <h2 className="text-base font-semibold text-[#111B21] dark:text-[#E9EDEF]">
              Share Code Contact
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 max-h-80 overflow-y-auto divide-y divide-black/5 dark:divide-white/5">
          {/* Option to share own Contact Code */}
          <button
            type="button"
            onClick={() => handleSelect(myProfile.contactCode, myProfile.displayName)}
            className="w-full flex items-center gap-3 px-2 py-3 text-left hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942] rounded-xl transition-colors cursor-pointer"
          >
            <Avatar src={myProfile.photoURL} name={myProfile.displayName} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                {myProfile.displayName} (My Code)
              </p>
              <p className="font-mono text-xs text-[#00A884]">{myProfile.contactCode}</p>
            </div>
            <Send className="w-4 h-4 text-[#00A884]" />
          </button>

          {contacts.map((c) => (
            <button
              key={c.contactUid}
              type="button"
              onClick={() => handleSelect(c.contactCode, c.nickname || c.displayName)}
              className="w-full flex items-center gap-3 px-2 py-3 text-left hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942] rounded-xl transition-colors cursor-pointer"
            >
              <Avatar src={c.photoURL} name={c.nickname || c.displayName} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                  {c.nickname || c.displayName}
                </p>
                <p className="font-mono text-xs text-[#667781] dark:text-[#8696A0]">
                  {c.contactCode}
                </p>
              </div>
              <Send className="w-4 h-4 text-[#667781]" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
