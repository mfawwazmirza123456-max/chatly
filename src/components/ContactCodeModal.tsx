import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, QrCode, RefreshCw, Search, UserPlus, X } from 'lucide-react';
import {
  addContactAndStartChat,
  isValidContactCodeFormat,
  lookupContactByCode,
  normalizeContactCode,
  regenerateUserContactCode,
} from '../services/chatlyService';
import type { ContactCodeEntry, UserProfile } from '../types/chatly';
import { Avatar } from './Avatar';

interface ContactCodeModalProps {
  isOpen: boolean;
  initialTab?: 'add' | 'mine';
  initialCode?: string;
  myProfile: UserProfile;
  onClose: () => void;
  onChatStarted: (chatId: string) => void;
  onProfileCodeUpdated: (newCode: string) => void;
}

export function ContactCodeModal({
  isOpen,
  initialTab = 'add',
  initialCode = '',
  myProfile,
  onClose,
  onChatStarted,
  onProfileCodeUpdated,
}: ContactCodeModalProps) {
  const [activeTab, setActiveTab] = useState<'add' | 'mine'>(initialTab);
  const [codeInput, setCodeInput] = useState(initialCode);
  const [nickname, setNickname] = useState('');
  const [lookupResult, setLookupResult] = useState<ContactCodeEntry | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);

  const runLookup = useCallback(async (rawInput: string) => {
    setLookupError(null);
    setLookupResult(null);

    const normalized = normalizeContactCode(rawInput);
    setCodeInput(normalized);

    if (!isValidContactCodeFormat(normalized)) {
      setLookupError('Enter a valid Contact Code in the format CHLY-XXXX-XX.');
      return;
    }

    setIsSearching(true);
    try {
      const found = await lookupContactByCode(normalized);
      if (!found) {
        setLookupError(`No Chatly user found with Contact Code ${normalized}.`);
      } else {
        setLookupResult(found);
        setNickname(found.displayName);
      }
    } catch (err) {
      setLookupError(
        err instanceof Error
          ? err.message
          : 'Unable to verify Contact Code right now. Please try again.'
      );
    } finally {
      setIsSearching(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    if (initialTab === 'add' && initialCode) {
      const normalized = normalizeContactCode(initialCode);
      setCodeInput(normalized);
      if (isValidContactCodeFormat(normalized)) {
        void runLookup(normalized);
      }
    }
  }, [isOpen, initialTab, initialCode, runLookup]);

  if (!isOpen) return null;

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    await runLookup(codeInput);
  };

  const handleAddContact = async () => {
    if (!lookupResult) return;
    setIsAdding(true);
    setLookupError(null);
    try {
      const chatId = await addContactAndStartChat(myProfile, lookupResult, nickname);
      onChatStarted(chatId);
      onClose();
    } catch {
      setLookupError('Could not add this contact. Please try again.');
    } finally {
      setIsAdding(false);
    }
  };

  const handleCopyCode = async () => {
    await navigator.clipboard.writeText(myProfile.contactCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleCopyInvite = async () => {
    const invite = `Add me on Chatly using my Contact Code: ${myProfile.contactCode}`;
    await navigator.clipboard.writeText(invite);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 1800);
  };

  const handleRegenerate = async () => {
    setIsRegenerating(true);
    try {
      const newCode = await regenerateUserContactCode(myProfile);
      onProfileCodeUpdated(newCode);
      setConfirmRegen(false);
    } finally {
      setIsRegenerating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chatly Code Contact"
        className="w-full max-w-md bg-white dark:bg-[#202C33] rounded-2xl shadow-xl border border-black/10 dark:border-white/10 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/8 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <QrCode className="w-5 h-5 text-[#00A884]" />
            <h2 className="text-base font-semibold text-[#111B21] dark:text-[#E9EDEF]">
              Code Contacts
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

        {/* Interactive Tab Switcher */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F0F2F5] dark:bg-[#111B21] rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('add')}
              className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'add'
                  ? 'bg-white dark:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] shadow-xs'
                  : 'text-[#54656F] dark:text-[#8696A0] hover:text-[#111B21] dark:hover:text-[#E9EDEF]'
              }`}
            >
              Add by Code
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('mine')}
              className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'mine'
                  ? 'bg-white dark:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] shadow-xs'
                  : 'text-[#54656F] dark:text-[#8696A0] hover:text-[#111B21] dark:hover:text-[#E9EDEF]'
              }`}
            >
              My Contact Code
            </button>
          </div>
        </div>

        <div className="p-5">
          {activeTab === 'add' ? (
            <div className="space-y-4">
              <form onSubmit={handleSearch} className="space-y-3">
                <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0]">
                  Enter a Chatly Contact Code (e.g. CHLY-7K9M-2P)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    placeholder="CHLY-XXXX-XX"
                    maxLength={120}
                    className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] border border-transparent focus:border-[#00A884] outline-none font-mono text-sm tracking-wider text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#8696A0]"
                  />
                  <button
                    type="submit"
                    disabled={isSearching || !codeInput.trim()}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#00A884] hover:bg-[#008F72] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Search className="w-4 h-4" />
                    {isSearching ? 'Checking' : 'Find'}
                  </button>
                </div>
              </form>

              {lookupError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/50 text-xs text-red-700 dark:text-red-300">
                  {lookupError}
                </div>
              )}

              {lookupResult && (
                <div className="p-4 rounded-xl bg-[#F7F8FA] dark:bg-[#111B21] border border-black/8 dark:border-white/10 space-y-4">
                  <div className="flex items-center gap-3">
                    <Avatar src={lookupResult.photoURL} name={lookupResult.displayName} size="lg" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                        {lookupResult.displayName}
                      </p>
                      <p className="font-mono text-xs text-[#00A884] mt-0.5">
                        {lookupResult.contactCode}
                      </p>
                      <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate mt-1">
                        {lookupResult.about || 'Hey there! I am using Chatly.'}
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1.5">
                      Save Nickname
                    </label>
                    <input
                      type="text"
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      maxLength={80}
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-white dark:bg-[#202C33] border border-black/10 dark:border-white/10 text-sm text-[#111B21] dark:text-[#E9EDEF] outline-none focus:border-[#00A884]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleAddContact}
                    disabled={isAdding}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#00A884] hover:bg-[#008F72] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    {isAdding ? 'Adding Contact...' : 'Add Contact & Start Chat'}
                  </button>
                </div>
              )}

              {!lookupResult && !lookupError && (
                <p className="text-xs text-[#667781] dark:text-[#8696A0] leading-relaxed">
                  Ask a friend to open their <strong className="font-medium text-[#111B21] dark:text-[#E9EDEF]">My Contact Code</strong> tab and share their 12-character code. You can also test messaging right away in your Saved Notes chat.
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center text-center space-y-4">
              <div className="flex items-center gap-3 w-full text-left pb-3 border-b border-black/6 dark:border-white/8">
                <Avatar src={myProfile.photoURL} name={myProfile.displayName} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                    {myProfile.displayName}
                  </p>
                  <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                    {myProfile.about}
                  </p>
                </div>
              </div>

              <div className="p-4 bg-white rounded-2xl border border-black/8 shadow-xs">
                <QRCodeSVG
                  value={`chatly:code:${myProfile.contactCode}`}
                  size={156}
                  bgColor="#FFFFFF"
                  fgColor="#111B21"
                  level="M"
                />
              </div>

              <div>
                <p className="text-xs text-[#667781] dark:text-[#8696A0]">Your Chatly Contact Code</p>
                <p className="font-mono text-2xl font-bold tracking-widest text-[#111B21] dark:text-[#E9EDEF] mt-1">
                  {myProfile.contactCode}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 w-full">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-[#00A884] hover:bg-[#008F72] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copiedCode ? 'Copied Code' : 'Copy Code'}
                </button>
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] hover:bg-black/8 dark:hover:bg-white/10 text-[#111B21] dark:text-[#E9EDEF] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedInvite ? <Check className="w-4 h-4 text-[#00A884]" /> : <Copy className="w-4 h-4" />}
                  {copiedInvite ? 'Copied Invite' : 'Copy Invite'}
                </button>
              </div>

              {!confirmRegen ? (
                <button
                  type="button"
                  onClick={() => setConfirmRegen(true)}
                  className="text-xs font-medium text-[#667781] dark:text-[#8696A0] hover:text-[#111B21] dark:hover:text-[#E9EDEF] inline-flex items-center gap-1.5 py-1 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Reset Contact Code
                </button>
              ) : (
                <div className="w-full p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs space-y-2">
                  <p className="text-amber-900 dark:text-amber-200">
                    Resetting replaces your old code immediately. Existing chats stay active.
                  </p>
                  <div className="flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmRegen(false)}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] font-medium cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleRegenerate}
                      disabled={isRegenerating}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-medium cursor-pointer"
                    >
                      {isRegenerating ? 'Resetting...' : 'Confirm Reset'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
