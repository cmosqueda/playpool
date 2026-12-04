import { useEffect, useState } from 'react';
import { useSearch } from '@tanstack/react-router';
import { Play, Plus, Radio, Trash2 } from 'lucide-react';
import type { HlsStreamItem } from '@shared/types';
import { fetchHlsStreams } from '@/lib/api';
import {
  deleteSavedHlsStream,
  listSavedHlsStreams,
  saveCustomHlsStream,
  type SavedHlsEntry,
} from '@/lib/storage';
import { validateClientHlsUrl } from '@/lib/adShieldClient';
import { toast } from '@/lib/toast';
import { HlsPlayer } from '@/components/HlsPlayer';

export function HlsStudioPage() {
  const search = useSearch({ from: '/hls' }) as { stream?: string; title?: string };

  const [demoStreams, setDemoStreams] = useState<HlsStreamItem[]>([]);
  const [savedStreams, setSavedStreams] = useState<SavedHlsEntry[]>([]);
  const [activeUrl, setActiveUrl] = useState<string>(
    search.stream || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'
  );
  const [activeTitle, setActiveTitle] = useState<string>(
    search.title || 'Big Buck Bunny (Adaptive 1080p HLS)'
  );
  const [customTitle, setCustomTitle] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    fetchHlsStreams().then(setDemoStreams).catch(() => {});
    listSavedHlsStreams().then(setSavedStreams).catch(() => {});
  }, []);

  useEffect(() => {
    if (search.stream) setActiveUrl(search.stream);
    if (search.title) setActiveTitle(search.title);
  }, [search.stream, search.title]);

  const handleSaveCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateClientHlsUrl(customUrl);
    if (!check.valid) {
      setFormError(check.reason ?? 'Invalid HLS URL.');
      return;
    }
    setFormError(null);
    const created = await saveCustomHlsStream(customTitle || 'My HLS Stream', customUrl);
    setSavedStreams((prev) => [created, ...prev]);
    setActiveUrl(created.streamUrl);
    setActiveTitle(created.title);
    setCustomTitle('');
    setCustomUrl('');
    toast.success('Stream Saved', created.title);
  };

  const handleDeleteSaved = async (id: string) => {
    await deleteSavedHlsStream(id);
    setSavedStreams((prev) => prev.filter((s) => s.id !== id));
    toast.info('Stream Removed');
  };

  return (
    <div className="space-y-8 pb-12">
      <div className="space-y-1">
        <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#30d158]">
          <Radio className="h-3.5 w-3.5" />
          HLS.js Studio · Ad-Free Native Playback
        </p>
        <h1 className="text-[28px] font-bold tracking-[-0.03em] text-white sm:text-[32px]">
          {activeTitle}
        </h1>
        <p className="text-[14px] text-[#ebebf5]/55">
          Play any direct <code className="text-white">.m3u8</code> stream with adaptive bitrate
          quality switching and local browser bookmarks.
        </p>
      </div>

      <HlsPlayer initialUrl={activeUrl} title={activeTitle} showUrlBar />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Built-in Demo Streams */}
        <section className="space-y-3 lg:col-span-7">
          <h2 className="px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-[#ebebf5]/45">
            Sample Adaptive Streams
          </h2>
          <div className="hig-frosted divide-y divide-white/[0.08] overflow-hidden rounded-[18px]">
            {demoStreams.map((stream) => {
              const isSelected = activeUrl === stream.streamUrl;
              return (
                <button
                  key={stream.id}
                  type="button"
                  onClick={() => {
                    setActiveUrl(stream.streamUrl);
                    setActiveTitle(stream.title);
                  }}
                  className={`flex w-full items-center justify-between gap-4 p-4 text-left transition ${
                    isSelected ? 'bg-white/[0.1]' : 'hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-[15px] font-medium text-white">{stream.title}</p>
                    <p className="text-[13px] text-[#ebebf5]/55">{stream.description}</p>
                    <p className="truncate font-mono text-[11px] text-[#ebebf5]/35">
                      {stream.streamUrl}
                    </p>
                  </div>
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                      isSelected ? 'bg-white text-black' : 'bg-white/[0.09] text-white'
                    }`}
                  >
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Local Saved Custom Streams */}
        <section className="space-y-3 lg:col-span-5">
          <h2 className="px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-[#ebebf5]/45">
            Saved Locally (IndexedDB)
          </h2>
          <div className="hig-frosted space-y-4 rounded-[18px] p-5">
            <form onSubmit={handleSaveCustom} className="space-y-2.5">
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Stream name"
                className="hig-input w-full rounded-[12px] px-3.5 py-2 text-[13px]"
              />
              <input
                type="url"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://example.com/stream/master.m3u8"
                className="hig-input w-full rounded-[12px] px-3.5 py-2 text-[13px]"
              />
              {formError && <p className="text-[12px] text-[#ff453a]">{formError}</p>}
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-[12px] bg-white px-4 py-2 text-[13px] font-semibold text-black transition hover:bg-white/90"
              >
                <Plus className="h-4 w-4" />
                Save &amp; Play
              </button>
            </form>

            <div className="divide-y divide-white/[0.07] border-t border-white/[0.08] pt-2">
              {savedStreams.length === 0 ? (
                <p className="py-3 text-[13px] text-[#ebebf5]/45">
                  No custom streams saved yet. Saved URLs remain strictly in your browser.
                </p>
              ) : (
                savedStreams.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between gap-2 py-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveUrl(entry.streamUrl);
                        setActiveTitle(entry.title);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-[13px] font-medium text-white hover:text-[#0a84ff]">
                        {entry.title}
                      </p>
                      <p className="truncate font-mono text-[11px] text-[#ebebf5]/40">
                        {entry.streamUrl}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSaved(entry.id)}
                      aria-label="Delete saved stream"
                      className="rounded-full p-1.5 text-[#ebebf5]/40 transition hover:bg-white/[0.08] hover:text-[#ff453a]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
