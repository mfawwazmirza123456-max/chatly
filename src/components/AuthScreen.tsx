import { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, MessageSquare, QrCode, User, UserPlus } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  onLogin: (input: { email: string; password: string }) => Promise<void>;
  onRegister: (input: { displayName: string; email: string; password: string }) => Promise<void>;
  authError: string | null;
}

export function AuthScreen({ onLogin, onRegister, authError }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setLocalError('Please enter your Chatly account email.');
      return;
    }
    if (mode === 'register' && !displayName.trim()) {
      setLocalError('Please enter your display name.');
      return;
    }
    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'login') {
        await onLogin({ email: trimmedEmail, password });
      } else {
        await onRegister({
          displayName: displayName.trim(),
          email: trimmedEmail,
          password,
        });
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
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
          {/* Left Chatly Account Sign-In Column */}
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
                {mode === 'login' ? 'Sign in to Chatly' : 'Open your Chatly account'}
              </h1>
              <p className="text-sm text-[#54656F] dark:text-[#8696A0] leading-relaxed mb-6">
                {mode === 'login'
                  ? 'Use the email and password you opened your Chatly account with.'
                  : 'Create your Chatly account to receive your unique CHLY Contact Code and start messaging.'}
              </p>

              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#F0F2F5] dark:bg-[#111B21] rounded-xl mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setLocalError(null);
                  }}
                  className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-white dark:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] shadow-xs'
                      : 'text-[#54656F] dark:text-[#8696A0] hover:text-[#111B21] dark:hover:text-[#E9EDEF]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setLocalError(null);
                  }}
                  className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-white dark:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] shadow-xs'
                      : 'text-[#54656F] dark:text-[#8696A0] hover:text-[#111B21] dark:hover:text-[#E9EDEF]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {activeError && (
                <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-700 dark:text-red-300">
                  {activeError}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                      Your Name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#667781] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Alex Rivera"
                        maxLength={80}
                        autoComplete="name"
                        className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-sm text-[#111B21] dark:text-[#E9EDEF] outline-none border border-transparent focus:border-[#00A884]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#667781] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      maxLength={160}
                      autoComplete="email"
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-sm text-[#111B21] dark:text-[#E9EDEF] outline-none border border-transparent focus:border-[#00A884]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#667781] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      minLength={6}
                      maxLength={128}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      className="w-full min-h-[44px] pl-10 pr-11 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-sm text-[#111B21] dark:text-[#E9EDEF] outline-none border border-transparent focus:border-[#00A884]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-[#667781] hover:text-[#111B21] dark:hover:text-[#E9EDEF] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#00A884] hover:bg-[#008F72] disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                >
                  {mode === 'register' && <UserPlus className="w-4 h-4" />}
                  {isSubmitting
                    ? mode === 'login'
                      ? 'Signing in...'
                      : 'Opening account...'
                    : mode === 'login'
                      ? 'Sign In to Chatly'
                      : 'Open Chatly Account'}
                </button>
              </form>
            </div>

            <p className="mt-6 flex items-center gap-1.5 text-xs text-[#667781] dark:text-[#8696A0]">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              Direct Chatly account authentication — no external sign-in required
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
                Every Chatly account gets a private 12-character code you can share or reset anytime.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
