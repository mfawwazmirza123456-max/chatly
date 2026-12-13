import { useState } from 'react';
import { ArrowRight, Image as ImageIcon, MessageSquare, QrCode, Sparkles, User } from 'lucide-react';
import { isSafeImageUrl } from '../services/chatlyService';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  onCreateProfile: (input: {
    displayName: string;
    about: string;
    photoURL: string;
  }) => Promise<void>;
  authError: string | null;
}

export function AuthScreen({ onCreateProfile, authError }: AuthScreenProps) {
  const [displayName, setDisplayName] = useState('');
  const [about, setAbout] = useState('Hey there! Add me on Chatly with my Contact Code.');
  const [photoURL, setPhotoURL] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const trimmedPhoto = photoURL.trim();
  const previewPhoto = trimmedPhoto && isSafeImageUrl(trimmedPhoto) ? trimmedPhoto : '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setLocalError('Please enter your name to create your Chatly profile.');
      return;
    }
    if (trimmedPhoto && !isSafeImageUrl(trimmedPhoto)) {
      setLocalError('Profile photo URL must start with http:// or https://.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onCreateProfile({
        displayName: trimmedName,
        about: about.trim() || 'Hey there! Add me on Chatly with my Contact Code.',
        photoURL: previewPhoto,
      });
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Unable to create your profile. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeError = localError || authError;

  return (
    <div className="min-h-screen bg-[#F0F2F5] dark:bg-[#111B21] flex flex-col">
      {/* Subtle WhatsApp-style top accent band */}
      <div className="h-44 bg-[#00A884] dark:bg-[#008069] w-full shrink-0" />

      <div className="flex-1 flex items-start justify-center px-4 -mt-28 pb-12">
        <div className="w-full max-w-4xl bg-white dark:bg-[#202C33] rounded-2xl shadow-lg border border-black/5 dark:border-white/5 overflow-hidden grid grid-cols-1 md:grid-cols-12">
          {/* Left Name & Profile Onboarding Column */}
          <div className="md:col-span-7 p-7 md:p-10 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-3 mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#00A884] text-white flex items-center justify-center">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                  <span className="text-xl font-bold tracking-tight text-[#111B21] dark:text-[#E9EDEF]">
                    Chatly
                  </span>
                </div>
                <PWAInstallButton />
              </div>

              <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-[#111B21] dark:text-[#E9EDEF] mb-2 text-balance">
                Create your Chatly profile
              </h1>
              <p className="text-sm text-[#54656F] dark:text-[#8696A0] leading-relaxed mb-6">
                Enter your name and profile details to get your personal CHLY Contact Code and jump straight into the Chatly homepage.
              </p>

              {/* Live Profile Preview */}
              <div className="mb-5 p-3.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#111B21] border border-black/6 dark:border-white/8 flex items-center gap-3.5">
                <Avatar src={previewPhoto} name={displayName.trim() || 'Chatly'} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                    {displayName.trim() || 'Your Name'}
                  </p>
                  <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate mt-0.5">
                    {about.trim() || 'Hey there! Add me on Chatly with my Contact Code.'}
                  </p>
                </div>
              </div>

              {activeError && (
                <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-700 dark:text-red-300">
                  {activeError}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                    Your Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#667781] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      autoFocus
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Alex Rivera"
                      maxLength={80}
                      autoComplete="name"
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-sm text-[#111B21] dark:text-[#E9EDEF] outline-none border border-transparent focus:border-[#00A884]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                    About / Profile Bio
                  </label>
                  <div className="relative">
                    <Sparkles className="w-4 h-4 text-[#667781] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={about}
                      onChange={(e) => setAbout(e.target.value)}
                      placeholder="Hey there! I am using Chatly."
                      maxLength={140}
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-sm text-[#111B21] dark:text-[#E9EDEF] outline-none border border-transparent focus:border-[#00A884]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                    Profile Photo URL (optional)
                  </label>
                  <div className="relative">
                    <ImageIcon className="w-4 h-4 text-[#667781] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      inputMode="url"
                      value={photoURL}
                      onChange={(e) => {
                        setPhotoURL(e.target.value);
                        setLocalError(null);
                      }}
                      placeholder="https://example.com/avatar.jpg"
                      maxLength={500}
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-sm text-[#111B21] dark:text-[#E9EDEF] outline-none border border-transparent focus:border-[#00A884]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#00A884] hover:bg-[#008F72] disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isSubmitting ? 'Creating Profile...' : 'Continue to Chatly Homepage'}
                  {!isSubmitting && <ArrowRight className="w-4 h-4" />}
                </button>
              </form>
            </div>

            <p className="mt-6 text-xs text-[#667781] dark:text-[#8696A0]">
              No password or sign-in required — your Chatly Contact Code is generated automatically.
            </p>
          </div>

          {/* Right Illustration Column */}
          <div className="md:col-span-5 bg-[#F7F8FA] dark:bg-[#111B21]/60 border-t md:border-t-0 md:border-l border-black/5 dark:border-white/5 flex flex-col items-center justify-center p-6">
            {!imgFailed ? (
              <img
                src="/src/assets/images/chatly_welcome_hero_1797162600995.jpg"
                alt="Chatly Contact Code messaging illustration"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full max-w-[280px] rounded-xl object-cover shadow-sm"
              />
            ) : (
              <div className="w-full max-w-[260px] aspect-[4/3] rounded-xl bg-gradient-to-br from-[#E7FCEB] to-[#D9FDD3] dark:from-[#005C4B]/40 dark:to-[#111B21] flex flex-col items-center justify-center p-6 text-center">
                <QrCode className="w-12 h-12 text-[#00A884] mb-3" />
                <span className="font-mono text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                  CHLY-7K9M-2P
                </span>
              </div>
            )}
            <div className="mt-5 text-center space-y-1">
              <p className="text-xs font-medium text-[#111B21] dark:text-[#E9EDEF]">
                Instant Contact Code Identity
              </p>
              <p className="font-mono text-sm font-semibold text-[#00A884] tracking-wider">
                CHLY-7K9M-2P
              </p>
              <p className="text-xs text-[#667781] dark:text-[#8696A0] max-w-[240px] pt-1">
                Every Chatly profile gets a private 12-character code you can share or reset anytime.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
