import { useState } from 'react';
import { Code2, Send, X } from 'lucide-react';

interface CodeSnippetModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSendCode: (language: string, code: string) => Promise<void>;
}

const LANGUAGES = [
  'typescript',
  'javascript',
  'python',
  'sql',
  'json',
  'bash',
  'html',
  'css',
];

export function CodeSnippetModal({ isOpen, onClose, onSendCode }: CodeSnippetModalProps) {
  const [language, setLanguage] = useState('typescript');
  const [code, setCode] = useState('');
  const [isSending, setIsSending] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setIsSending(true);
    try {
      await onSendCode(language, code);
      setCode('');
      onClose();
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Send Code Snippet"
        className="w-full max-w-lg bg-white dark:bg-[#202C33] rounded-2xl shadow-xl border border-black/10 dark:border-white/10 overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/8 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <Code2 className="w-5 h-5 text-[#00A884]" />
            <h2 className="text-base font-semibold text-[#111B21] dark:text-[#E9EDEF]">
              Share Code Snippet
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1.5">
              Language
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-sm font-mono text-[#111B21] dark:text-[#E9EDEF] outline-none border border-transparent focus:border-[#00A884]"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0] mb-1.5">
              Code
            </label>
            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              rows={8}
              maxLength={4000}
              placeholder="Paste or type code here..."
              className="w-full p-3.5 rounded-xl bg-[#0F172A] text-[#E2E8F0] font-mono text-xs leading-relaxed outline-none border border-slate-700 focus:border-[#00A884] resize-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl text-sm font-medium text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSending || !code.trim()}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#00A884] hover:bg-[#008F72] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {isSending ? 'Sending...' : 'Send Code'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
