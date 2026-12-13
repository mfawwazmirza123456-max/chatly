import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isGroup?: boolean;
  hasStatusRing?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-xs',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-24 h-24 text-2xl',
};

const AVATAR_TONES = [
  'bg-emerald-600 text-white',
  'bg-teal-700 text-white',
  'bg-cyan-700 text-white',
  'bg-sky-700 text-white',
  'bg-slate-700 text-white',
  'bg-amber-700 text-white',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getToneIndex(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % AVATAR_TONES.length;
}

function isSafeHttpSrc(src?: string): boolean {
  if (!src) return false;
  try {
    const parsed = new URL(src);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function Avatar({ src, name, size = 'md', isGroup = false, hasStatusRing = false }: AvatarProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const sizeCls = SIZE_CLASSES[size];
  const toneCls = AVATAR_TONES[getToneIndex(name || 'Chatly')];

  const ringCls = hasStatusRing
    ? 'ring-2 ring-[#00A884] ring-offset-2 ring-offset-white dark:ring-offset-[#111B21]'
    : '';

  if (src && isSafeHttpSrc(src) && !imgError) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeCls} ${ringCls} rounded-full object-cover shrink-0 bg-slate-200 dark:bg-slate-700`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`${sizeCls} ${toneCls} ${ringCls} rounded-full flex items-center justify-center font-semibold shrink-0 select-none`}
    >
      {isGroup ? <Users className="w-1/2 h-1/2" /> : getInitials(name)}
    </div>
  );
}
