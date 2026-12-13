import { useState } from 'react';
import { Check, Users, X } from 'lucide-react';
import { createGroupChat } from '../services/chatlyService';
import type { SavedContact, UserProfile } from '../types/chatly';
import { Avatar } from './Avatar';

interface NewGroupModalProps {
  isOpen: boolean;
  myProfile: UserProfile;
  contacts: SavedContact[];
  onClose: () => void;
  onGroupCreated: (chatId: string) => void;
}

export function NewGroupModal({
  isOpen,
  myProfile,
  contacts,
  onClose,
  onGroupCreated,
}: NewGroupModalProps) {
  const [title, setTitle] = useState('');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const toggleMember = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : prev.length < 19 ? [...prev, uid] : prev
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Enter a group name.');
      return;
    }
    setIsCreating(true);
    setError(null);
    try {
      const selectedContacts = contacts.filter((c) => selectedUids.includes(c.contactUid));
      const chatId = await createGroupChat(myProfile, title.trim(), selectedContacts);
      setTitle('');
      setSelectedUids([]);
      onGroupCreated(chatId);
      onClose();
    } catch {
      setError('Failed to create group. Please try again.');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="New Group Chat"
        className="w-full max-w-md bg-white dark:bg-[#202C33] rounded-2xl shadow-xl border border-black/10 dark:border-white/10 overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/8 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[#00A884]" />
            <h2 className="text-base font-semibold text-[#111B21] dark:text-[#E9EDEF]">
              New Group
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1.5">
              Group Subject
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Weekend Builders"
              maxLength={100}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] border border-transparent focus:border-[#00A884] outline-none text-sm text-[#111B21] dark:text-[#E9EDEF]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-[#54656F] dark:text-[#8696A0]">
                Select Code Contacts
              </span>
              <span className="font-mono text-xs text-[#00A884] tabular-nums">
                {selectedUids.length} selected
              </span>
            </div>

            <div className="max-h-56 overflow-y-auto rounded-xl border border-black/8 dark:border-white/10 divide-y divide-black/5 dark:divide-white/5">
              {contacts.length === 0 ? (
                <div className="p-4 text-center text-xs text-[#667781] dark:text-[#8696A0]">
                  Add contacts via Contact Code first, or create a solo workspace group now.
                </div>
              ) : (
                contacts.map((contact) => {
                  const checked = selectedUids.includes(contact.contactUid);
                  return (
                    <button
                      key={contact.contactUid}
                      type="button"
                      onClick={() => toggleMember(contact.contactUid)}
                      className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942] transition-colors cursor-pointer"
                    >
                      <Avatar src={contact.photoURL} name={contact.nickname} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                          {contact.nickname}
                        </p>
                        <p className="font-mono text-xs text-[#667781] dark:text-[#8696A0]">
                          {contact.contactCode}
                        </p>
                      </div>
                      <div
                        className={`w-5 h-5 rounded-md flex items-center justify-center border transition-colors ${
                          checked
                            ? 'bg-[#00A884] border-[#00A884] text-white'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl text-sm font-medium text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreating || !title.trim()}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#00A884] hover:bg-[#008F72] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {isCreating ? 'Creating...' : 'Create Group'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
