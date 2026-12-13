import { useEffect, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff, Volume2 } from 'lucide-react';
import type { CallLog } from '../types/chatly';
import { Avatar } from './Avatar';

interface CallOverlayProps {
  call: CallLog | null;
  myUid: string;
  peerPhoto?: string;
  peerCode?: string;
  onAnswer: (call: CallLog) => Promise<void>;
  onEnd: (call: CallLog, durationSec: number) => Promise<void>;
}

export function CallOverlay({
  call,
  myUid,
  peerPhoto,
  peerCode,
  onAnswer,
  onEnd,
}: CallOverlayProps) {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isSpeaker, setIsSpeaker] = useState(true);

  useEffect(() => {
    if (!call || call.status !== 'connected') {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [call?.id, call?.status]);

  if (!call || call.status === 'ended' || call.status === 'missed') {
    return null;
  }

  const isCaller = call.callerId === myUid;
  const peerName = isCaller ? call.calleeName : call.callerName;
  const mins = Math.floor(elapsedSec / 60);
  const secs = elapsedSec % 60;
  const formattedTimer = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-50 bg-[#0B141A]/95 backdrop-blur-md flex flex-col items-center justify-between py-12 px-6 text-white">
      <div className="text-center space-y-2">
        <p className="text-xs font-medium text-[#00A884] tracking-wide">
          Chatly {call.callType === 'video' ? 'Video Call' : 'Voice Call'}
        </p>
        <h2 className="text-2xl font-bold">{peerName}</h2>
        {peerCode && (
          <p className="font-mono text-xs text-[#8696A0]">{peerCode}</p>
        )}
        <p className="font-mono text-sm text-[#AEBAC1] tabular-nums pt-1">
          {call.status === 'ringing'
            ? isCaller
              ? 'Ringing...'
              : 'Incoming call...'
            : formattedTimer}
        </p>
      </div>

      <div className="relative flex items-center justify-center">
        <Avatar src={peerPhoto} name={peerName} size="xl" />
      </div>

      <div className="flex items-center gap-4">
        {!isCaller && call.status === 'ringing' ? (
          <>
            <button
              type="button"
              onClick={() => onEnd(call, 0)}
              aria-label="Decline call"
              className="w-14 h-14 rounded-full bg-red-600 hover:bg-red-700 flex items-center justify-center transition-colors cursor-pointer"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={() => onAnswer(call)}
              aria-label="Answer call"
              className="w-14 h-14 rounded-full bg-[#00A884] hover:bg-[#008F72] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Phone className="w-6 h-6" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isMuted ? 'bg-white text-[#111B21]' : 'bg-white/12 hover:bg-white/20 text-white'
              }`}
            >
              {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {call.callType === 'video' ? (
              <button
                type="button"
                onClick={() => setIsCameraOff((v) => !v)}
                aria-label={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
                className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  isCameraOff ? 'bg-white text-[#111B21]' : 'bg-white/12 hover:bg-white/20 text-white'
                }`}
              >
                {isCameraOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsSpeaker((s) => !s)}
                aria-label="Toggle speaker"
                className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  isSpeaker ? 'bg-white/25 text-white' : 'bg-white/12 hover:bg-white/20 text-white'
                }`}
              >
                <Volume2 className="w-5 h-5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onEnd(call, elapsedSec)}
              aria-label="End call"
              className="w-14 h-14 rounded-full bg-red-600 hover:bg-red-700 flex items-center justify-center transition-colors cursor-pointer"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
