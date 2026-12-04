import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { validateClientHlsUrl } from '@/lib/adShieldClient';
import { saveCustomHlsStream } from '@/lib/storage';
import { toast } from '@/lib/toast';

interface QualityLevel {
  index: number;
  label: string;
}

interface HlsPlayerProps {
  initialUrl: string;
  title?: string;
  posterUrl?: string | null;
  initialTimeSeconds?: number;
  onProgress?: (currentTime: number, duration: number) => void;
  showUrlBar?: boolean;
}

export function HlsPlayer({
  initialUrl,
  title = 'HLS Stream',
  posterUrl,
  initialTimeSeconds = 0,
  onProgress,
  showUrlBar = true,
}: HlsPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const lastSavedRef = useRef<number>(0);

  const [streamUrl, setStreamUrl] = useState(initialUrl);
  const [urlInput, setUrlInput] = useState(initialUrl);
  const [levels, setLevels] = useState<QualityLevel[]>([]);
  const [activeLevel, setActiveLevel] = useState<number>(-1);
  const [currentResolution, setCurrentResolution] = useState<string>('Auto');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  useEffect(() => {
    setStreamUrl(initialUrl);
    setUrlInput(initialUrl);
  }, [initialUrl]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return;

    const check = validateClientHlsUrl(streamUrl);
    if (!check.valid) {
      setError(check.reason ?? 'Invalid HLS stream URL.');
      setLoading(false);
      return;
    }

    setError(null);
    setLoading(true);
    setLevels([]);
    setActiveLevel(-1);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const seekOnReady = () => {
      if (initialTimeSeconds > 5 && video.duration && initialTimeSeconds < video.duration - 10) {
        video.currentTime = initialTimeSeconds;
      }
      setLoading(false);
    };

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 90,
      });
      hlsRef.current = hls;

      hls.loadSource(streamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        const mapped: QualityLevel[] = data.levels.map((lvl, index) => ({
          index,
          label: lvl.height ? `${lvl.height}p` : `${Math.round(lvl.bitrate / 1000)} kbps`,
        }));
        setLevels(mapped);
        seekOnReady();
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
        const lvl = hls.levels[data.level];
        if (lvl?.height) {
          setCurrentResolution(`${lvl.height}p`);
        }
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          setError('Network or CORS error loading this .m3u8 stream. Check URL or stream CORS headers.');
          hls.startLoad();
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
        } else {
          setError(`Fatal HLS error: ${data.details}`);
          hls.destroy();
        }
        setLoading(false);
      });

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    }

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = streamUrl;
      video.addEventListener('loadedmetadata', seekOnReady, { once: true });
      return () => {
        video.removeEventListener('loadedmetadata', seekOnReady);
      };
    }

    setError('HLS playback is not supported in this browser.');
    setLoading(false);
  }, [streamUrl, reloadNonce, initialTimeSeconds]);

  const handleQualityChange = (levelIndex: number) => {
    setActiveLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
    if (levelIndex === -1) {
      setCurrentResolution('Auto');
    } else {
      const found = levels.find((l) => l.index === levelIndex);
      if (found) setCurrentResolution(found.label);
    }
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video || !onProgress) return;
    const now = Date.now();
    if (now - lastSavedRef.current > 4000 && video.currentTime > 1) {
      lastSavedRef.current = now;
      onProgress(video.currentTime, video.duration || 0);
    }
  };

  const handleLoadUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateClientHlsUrl(urlInput);
    if (!check.valid) {
      setError(check.reason ?? 'Invalid stream URL.');
      return;
    }
    setStreamUrl(urlInput.trim());
  };

  const handleSaveLocal = async () => {
    const check = validateClientHlsUrl(urlInput);
    if (!check.valid) {
      toast.error('Invalid Stream URL', check.reason);
      return;
    }
    await saveCustomHlsStream(title, urlInput.trim());
    setSavedNotice(true);
    toast.success('HLS Stream Saved', title);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div className="space-y-3">
      <div className="relative aspect-video w-full overflow-hidden rounded-[20px] bg-black ring-1 ring-white/[0.1]">
        <video
          ref={videoRef}
          controls
          playsInline
          poster={posterUrl ?? undefined}
          onTimeUpdate={handleTimeUpdate}
          className="h-full w-full bg-black object-contain"
        />

        {loading && !error && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/50 backdrop-blur-sm">
            <Loader2 className="h-7 w-7 animate-spin text-white/80" />
            <span className="text-[13px] font-medium text-[#ebebf5]/75">Loading HLS stream…</span>
          </div>
        )}

        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#111113]/95 p-6 text-center backdrop-blur-xl">
            <AlertTriangle className="h-8 w-8 text-[#ff9f0a]" />
            <p className="max-w-md text-[14px] text-[#f5f5f7]">{error}</p>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-black transition hover:bg-white/90"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Try Again
            </button>
          </div>
        )}
      </div>

      {/* Flat Frosted Controls Toolbar */}
      <div className="hig-frosted flex flex-wrap items-center justify-between gap-3 rounded-[16px] px-4 py-2.5 text-[12px]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#30d158]">
            <ShieldCheck className="h-4 w-4" />
            Native HLS.js · Ad-Free
          </span>
          <span className="text-white/20">·</span>
          <span className="text-[#ebebf5]/65">
            Resolution <strong className="font-semibold text-white">{currentResolution}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {levels.length > 0 && (
            <label className="inline-flex items-center gap-1.5 text-[#ebebf5]/65">
              <Sliders className="h-3.5 w-3.5" />
              <select
                value={activeLevel}
                onChange={(e) => handleQualityChange(Number(e.target.value))}
                className="hig-input rounded-[10px] px-2.5 py-1 text-[12px]"
              >
                <option value={-1} className="bg-[#1c1c1e]">Auto (ABR)</option>
                {levels.map((lvl) => (
                  <option key={lvl.index} value={lvl.index} className="bg-[#1c1c1e]">
                    {lvl.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="hig-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium text-[#f5f5f7]"
          >
            <RefreshCw className="h-3 w-3" />
            Reload
          </button>
        </div>
      </div>

      {showUrlBar && (
        <form
          onSubmit={handleLoadUrl}
          className="hig-frosted flex flex-col gap-2 rounded-[16px] p-3 sm:flex-row"
        >
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Paste any direct HLS (.m3u8) URL…"
            className="hig-input flex-1 rounded-[12px] px-3.5 py-2 text-[13px]"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-[12px] bg-white px-4 py-2 text-[13px] font-semibold text-black transition hover:bg-white/90"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Play
            </button>
            <button
              type="button"
              onClick={handleSaveLocal}
              className="hig-pill inline-flex items-center gap-1.5 rounded-[12px] px-3.5 py-2 text-[13px] font-medium text-[#f5f5f7]"
            >
              {savedNotice ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#30d158]" />
                  Saved
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  Save
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
