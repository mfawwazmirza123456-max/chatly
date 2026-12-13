import { useState } from 'react';
import { Code2, Lock, MessageSquare, QrCode, ShieldCheck } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  onSignIn: () => Promise<void>;
  authError: string | null;
}

export function AuthScreen({ onSignIn, authError }: AuthScreenProps) {
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const handleClick = async () => {
    setIsSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F0F2F5] dark:bg-[#111B21] flex flex-col">
      {/* Subtle WhatsApp-style top accent band */}
      <div className="h-48 bg-[#00A884] dark:bg-[#008069] w-full shrink-0" />

      <div className="flex-1 flex items-start justify-center px-4 -mt-32 pb-12">
        <div className="w-full max-w-4xl bg-white dark:bg-[#202C33] rounded-2xl shadow-lg border border-black/5 dark:border-white/5 overflow-hidden grid grid-cols-1 md:grid-cols-12">
          {/* Left Sign-In Column */}
          <div className="md:col-span-7 p-8 md:p-10 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-3 mb-8">
                <div className="w-10 h-10 rounded-xl bg-[#00A884] text-white flex items-center justify-center">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <span className="text-xl font-bold tracking-tight text-[#111B21] dark:text-[#E9EDEF]">
                  Chatly
                </span>
              </div>

              <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-[#111B21] dark:text-[#E9EDEF] mb-3 text-balance">
                Private messaging, connected by Contact Codes
              </h1>
              <p className="text-sm md:text-base text-[#54656F] dark:text-[#8696A0] leading-relaxed mb-8">
                Chat in real time with friends and teams without sharing your phone number. Exchange a unique Chatly Code, share code snippets, and collaborate across devices.
              </p>

              <div className="space-y-4 mb-8">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#E7FCEB] dark:bg-[#005C4B]/40 text-[#008069] dark:text-[#00A884] flex items-center justify-center shrink-0 mt-0.5">
                    <QrCode className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                      Unique Contact Codes
                    </h2>
                    <p className="text-xs text-[#54656F] dark:text-[#8696A0] mt-0.5">
                      Every account receives a scannable CHLY-XXXX-XX code you can share or reset anytime.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#E7FCEB] dark:bg-[#005C4B]/40 text-[#008069] dark:text-[#00A884] flex items-center justify-center shrink-0 mt-0.5">
                    <Code2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                      Built for Text, Voice &amp; Code
                    </h2>
                    <p className="text-xs text-[#54656F] dark:text-[#8696A0] mt-0.5">
                      Send formatted code blocks, contact cards, voice clips, group threads, and 24-hour statuses.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div>
              {authError && (
                <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-700 dark:text-red-300">
                  {authError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleClick}
                  disabled={isSigningIn}
                  className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-3 px-6 py-3 rounded-xl bg-[#00A884] hover:bg-[#008F72] disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {isSigningIn ? 'Signing in...' : 'Continue with Google'}
                </button>
                <PWAInstallButton />
              </div>

              <p className="mt-4 flex items-center gap-1.5 text-xs text-[#667781] dark:text-[#8696A0]">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                Secured with Google Authentication and isolated contact lookup
              </p>
            </div>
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
            <div className="mt-5 text-center">
              <p className="text-xs font-medium text-[#111B21] dark:text-[#E9EDEF]">
                Sample Contact Code Format
              </p>
              <p className="font-mono text-sm font-semibold text-[#00A884] mt-1 tracking-wider">
                CHLY-7K9M-2P
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
