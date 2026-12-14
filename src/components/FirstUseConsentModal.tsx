import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Database,
  FileText,
  History,
  ListVideo,
  Lock,
  Radio,
  RotateCcw,
  ShieldCheck,
  Sliders,
  X,
} from 'lucide-react';
import { PlayPoolLogo } from './PlayPoolLogo';
import {
  acceptUserConsent,
  CONSENT_POLICY_VERSION,
  revokeUserConsent,
} from '@/lib/storage';

interface FirstUseConsentModalProps {
  /** When true, blocks the entire app until accepted (no dismiss button / Escape blocked). */
  blocking: boolean;
  initialTab?: 'overview' | 'privacy' | 'terms';
  onAccepted: () => void;
  onCloseReview?: () => void;
  onRevoked?: () => void;
}

const DISAGREE_COUNTDOWN_SECONDS = 5;

export function FirstUseConsentModal({
  blocking,
  initialTab = 'overview',
  onAccepted,
  onCloseReview,
  onRevoked,
}: FirstUseConsentModalProps) {
  const [activeTab, setActiveTab] = useState<'overview' | 'privacy' | 'terms'>(initialTab);
  const [checked, setChecked] = useState<boolean>(false);
  const [phase, setPhase] = useState<'prompt' | 'closing' | 'closed'>('prompt');
  const [countdown, setCountdown] = useState<number>(DISAGREE_COUNTDOWN_SECONDS);

  // Lock body scroll while modal is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Prevent Escape dismissal when blocking; allow Escape when in review-only mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (blocking) {
          e.preventDefault();
          e.stopPropagation();
        } else if (onCloseReview) {
          onCloseReview();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [blocking, onCloseReview]);

  // Forced close countdown when user disagrees
  useEffect(() => {
    if (phase !== 'closing') return;
    if (countdown <= 0) {
      setPhase('closed');
      try {
        window.close();
      } catch {
        // browsers may restrict window.close on user-opened tabs
      }
      try {
        window.location.replace('about:blank');
      } catch {
        // fallback remains locked on the 'closed' screen
      }
      return;
    }

    const timer = window.setTimeout(() => {
      setCountdown((c) => c - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [phase, countdown]);

  const handleAgree = () => {
    if (!checked) return;
    acceptUserConsent();
    onAccepted();
  };

  const handleDisagree = () => {
    revokeUserConsent();
    setCountdown(DISAGREE_COUNTDOWN_SECONDS);
    setPhase('closing');
  };

  const handleReturnToAgreement = () => {
    setCountdown(DISAGREE_COUNTDOWN_SECONDS);
    setPhase('prompt');
  };

  const handleRevokeFromReview = () => {
    revokeUserConsent();
    if (onRevoked) {
      onRevoked();
    } else {
      setCountdown(DISAGREE_COUNTDOWN_SECONDS);
      setPhase('closing');
    }
  };

  const progressPct = Math.max(
    0,
    Math.min(100, ((DISAGREE_COUNTDOWN_SECONDS - countdown) / DISAGREE_COUNTDOWN_SECONDS) * 100)
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="playpool-consent-title"
      className="hig-backdrop-enter fixed inset-0 z-[100] flex items-stretch justify-center bg-(--c-ink-deep)/88 p-0 sm:items-center sm:p-4"
    >
      {phase === 'closing' || phase === 'closed' ? (
        <div className="hig-frosted flex h-[100dvh] w-full max-w-none flex-col items-center justify-center rounded-none border-0 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] text-center shadow-2xl sm:h-auto sm:max-w-md sm:rounded-[24px] sm:border sm:border-(--c-white)/[0.12]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] bg-(--c-red)/15 text-(--c-red)">
            <AlertTriangle className="h-6 w-6" />
          </div>

          <h2
            id="playpool-consent-title"
            className="mt-4 text-[20px] font-bold tracking-[-0.02em] text-(--c-white)"
          >
            {phase === 'closing' ? 'Agreement Declined' : 'PlayPool Session Closed'}
          </h2>

          <p className="mt-2 text-[13px] leading-relaxed text-(--c-label)/65">
            {phase === 'closing'
              ? 'Because you disagreed with the Data Privacy Policy, Terms & Conditions, and local browser storage notice, PlayPool cannot be used and will close automatically.'
              : 'Access to PlayPool is locked because the First-Time Use Agreement was declined. You may close this browser tab or return to review and accept the agreement.'}
          </p>

          {phase === 'closing' && (
            <div className="mt-5 space-y-2.5">
              <div className="text-[28px] font-bold tabular-nums text-(--c-red)">
                Closing in {countdown}s
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-(--c-white)/[0.1]">
                <div
                  className="h-full rounded-full bg-(--c-red) transition-all duration-1000 ease-linear"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-col gap-2">
            <button
              type="button"
              onClick={handleReturnToAgreement}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-[13px] font-semibold text-black transition hover:bg-white/90"
            >
              <RotateCcw className="h-4 w-4" />
              Review Agreement Again
            </button>
          </div>
        </div>
      ) : (
        <div className="hig-frosted hig-sheet-enter flex h-[100dvh] max-h-none w-full max-w-none flex-col overflow-hidden rounded-none border-0 shadow-2xl sm:h-auto sm:max-h-[90vh] sm:max-w-2xl sm:rounded-[24px] sm:border sm:border-(--c-white)/[0.12]">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-(--c-white)/[0.08] px-5 pb-4 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 sm:py-5">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5">
                <PlayPoolLogo size="sm" />
                <span className="rounded-full bg-(--c-white)/[0.08] px-2.5 py-0.5 text-[10.5px] font-semibold text-(--c-label)/70">
                  Policy v{CONSENT_POLICY_VERSION}
                </span>
              </div>
              <h2
                id="playpool-consent-title"
                className="text-[20px] font-bold tracking-[-0.02em] text-(--c-white)"
              >
                {blocking ? 'First-Time Use Agreement' : 'Data Privacy Policy & Terms'}
              </h2>
              <p className="text-[12.5px] text-(--c-label)/60">
                {blocking
                  ? 'Please review how PlayPool uses local browser storage and agree to continue.'
                  : 'Review PlayPool’s zero-personal-data privacy policy and terms of use.'}
              </p>
            </div>
            {!blocking && onCloseReview && (
              <button
                type="button"
                onClick={onCloseReview}
                aria-label="Close policy dialog"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-(--c-white)/[0.08] text-(--c-label)/75 transition hover:bg-(--c-white)/[0.16] hover:text-(--c-white)"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Segmented Policy Tabs */}
          <div className="border-b border-(--c-white)/[0.08] px-5 py-3 sm:px-6">
            <div className="hig-segmented inline-flex w-full rounded-[11px] p-1 text-[12px] sm:w-auto">
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className={`flex-1 rounded-[8px] px-3.5 py-1.5 font-medium transition sm:flex-none ${
                  activeTab === 'overview'
                    ? 'hig-segmented-active font-semibold'
                    : 'text-(--c-label)/60 hover:text-(--c-white)'
                }`}
              >
                Local Storage
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('privacy')}
                className={`flex-1 rounded-[8px] px-3.5 py-1.5 font-medium transition sm:flex-none ${
                  activeTab === 'privacy'
                    ? 'hig-segmented-active font-semibold'
                    : 'text-(--c-label)/60 hover:text-(--c-white)'
                }`}
              >
                Privacy
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('terms')}
                className={`flex-1 rounded-[8px] px-3.5 py-1.5 font-medium transition sm:flex-none ${
                  activeTab === 'terms'
                    ? 'hig-segmented-active font-semibold'
                    : 'text-(--c-label)/60 hover:text-(--c-white)'
                }`}
              >
                Terms &amp; Conditions
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-5 text-[13px] leading-relaxed text-(--c-label)/75 sm:px-6">
            {activeTab === 'overview' && (
              <>
                <div className="rounded-[16px] border border-(--c-green)/25 bg-(--c-green)/10 p-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-(--c-green)/20 text-(--c-green)">
                      <ShieldCheck className="h-4.5 w-4.5" />
                    </span>
                    <div>
                      <p className="text-[14px] font-semibold text-(--c-white)">
                        PlayPool Does Not Collect Private Personal Data
                      </p>
                      <p className="mt-1 text-[12.5px] text-(--c-label)/75">
                        No account sign-up is required. PlayPool does <strong>not</strong> collect,
                        store on remote servers, sell, or share your name, email address, phone
                        number, payment details, or personal identity profiles.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-(--c-label)/50">
                    <Database className="h-3.5 w-3.5" />
                    What Is Stored Locally in Your Browser (IndexedDB &amp; Local Storage)
                  </div>
                  <p className="text-[12.5px] text-(--c-label)/65">
                    PlayPool only stores app data directly on your own device so your library stays
                    available between visits:
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="flex items-start gap-2.5 rounded-[12px] bg-(--c-white)/[0.045] p-3">
                      <ListVideo className="mt-0.5 h-4 w-4 shrink-0 text-(--c-blue2)" />
                      <div>
                        <p className="text-[12.5px] font-semibold text-(--c-white)">Custom Playlists</p>
                        <p className="text-[11.5px] text-(--c-label)/55">
                          Playlist names, descriptions, and titles you add.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5 rounded-[12px] bg-(--c-white)/[0.045] p-3">
                      <Bookmark className="mt-0.5 h-4 w-4 shrink-0 text-(--c-green)" />
                      <div>
                        <p className="text-[12.5px] font-semibold text-(--c-white)">Bookmarks &amp; Up Next</p>
                        <p className="text-[11.5px] text-(--c-label)/55">
                          Movies, series, and anime you bookmark for later.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5 rounded-[12px] bg-(--c-white)/[0.045] p-3">
                      <History className="mt-0.5 h-4 w-4 shrink-0 text-(--c-purple)" />
                      <div>
                        <p className="text-[12.5px] font-semibold text-(--c-white)">Watch History &amp; Progress</p>
                        <p className="text-[11.5px] text-(--c-label)/55">
                          Last watched episode, timestamp, and preferred audio track.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5 rounded-[12px] bg-(--c-white)/[0.045] p-3">
                      <Radio className="mt-0.5 h-4 w-4 shrink-0 text-(--c-orange)" />
                      <div>
                        <p className="text-[12.5px] font-semibold text-(--c-white)">HLS Links &amp; Preferences</p>
                        <p className="text-[11.5px] text-(--c-label)/55">
                          Saved custom .m3u8 URLs, recent searches, and shield/UI settings.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <p className="flex items-center gap-2 rounded-[12px] bg-(--c-white)/[0.04] px-3.5 py-2.5 text-[12px] text-(--c-label)/60">
                  <Sliders className="h-4 w-4 shrink-0 text-(--c-label)/50" />
                  You have full control to export a JSON backup or permanently clear all local
                  browser data anytime in Library or Settings.
                </p>
              </>
            )}

            {activeTab === 'privacy' && (
              <div className="space-y-4 text-[12.5px]">
                <section className="space-y-1">
                  <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-(--c-white)">
                    <Lock className="h-4 w-4 text-(--c-green)" />
                    1. No Collection of Private Personal Data
                  </h3>
                  <p>
                    PlayPool operates on a strict local-first, zero-account model. We do not
                    collect, request, log, sell, or transmit private personal information (such as
                    your legal name, email address, phone number, physical address, credentials, or
                    personal device identifiers).
                  </p>
                </section>

                <section className="space-y-1">
                  <h3 className="text-[14px] font-semibold text-(--c-white)">
                    2. Local Browser Storage Scope
                  </h3>
                  <p>
                    PlayPool stores data solely inside your local browser storage (
                    <code className="text-(--c-white)">IndexedDB</code> and{' '}
                    <code className="text-(--c-white)">localStorage</code>) on your device. Stored data is
                    strictly limited to items you explicitly add or configure inside the app:
                    playlists, bookmarks / Up Next items, watch history &amp; resume timestamps,
                    saved custom HLS (<code className="text-(--c-white)">.m3u8</code>) stream links,
                    recent in-app searches, playback/shield preferences, and your consent acceptance
                    record.
                  </p>
                </section>

                <section className="space-y-1">
                  <h3 className="text-[14px] font-semibold text-(--c-white)">
                    3. Third-Party Metadata &amp; Video Embeds
                  </h3>
                  <p>
                    Catalog posters, titles, and episode metadata are loaded from public APIs (such
                    as TMDB and AniList). When you play media through third-party embed servers,
                    those external video frames are hosted by independent providers governed by
                    their own privacy policies and cookies. PlayPool sends{' '}
                    <code className="text-(--c-white)">Referrer-Policy: no-referrer</code> and offers
                    sandbox/extension shield protections to minimize third-party tracking.
                  </p>
                </section>

                <section className="space-y-1">
                  <h3 className="text-[14px] font-semibold text-(--c-white)">
                    4. Your Control &amp; Data Deletion
                  </h3>
                  <p>
                    Because your library resides exclusively in your browser, clearing your browser
                    site data or using PlayPool’s Clear Local Data action in Library/Settings
                    immediately and permanently deletes all stored records from your device.
                  </p>
                </section>
              </div>
            )}

            {activeTab === 'terms' && (
              <div className="space-y-4 text-[12.5px]">
                <section className="space-y-1">
                  <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-(--c-white)">
                    <FileText className="h-4 w-4 text-(--c-blue2)" />
                    1. Acceptance Required
                  </h3>
                  <p>
                    By clicking <strong>Agree &amp; Continue</strong>, you confirm that you have
                    read and accepted these Terms &amp; Conditions and the Data Privacy Policy, and
                    consent to PlayPool storing your playlists, bookmarks, watch history, and
                    settings in local browser storage. If you disagree, you may not use PlayPool.
                  </p>
                </section>

                <section className="space-y-1">
                  <h3 className="text-[14px] font-semibold text-(--c-white)">
                    2. Third-Party Embed &amp; Content Disclaimer
                  </h3>
                  <p>
                    PlayPool is a media discovery and player interface that displays public catalog
                    metadata and connects to external third-party embed providers or user-supplied
                    HLS (<code className="text-(--c-white)">.m3u8</code>) streams. PlayPool does not host,
                    upload, or control third-party media files, streams, or external server uptime.
                  </p>
                </section>

                <section className="space-y-1">
                  <h3 className="text-[14px] font-semibold text-(--c-white)">
                    3. Local Data Responsibility
                  </h3>
                  <p>
                    All bookmarks, playlists, watch history, and custom HLS URLs are saved locally
                    on your browser. You are responsible for backing up your library via JSON export
                    before clearing browser storage or switching devices.
                  </p>
                </section>

                <section className="space-y-1">
                  <h3 className="text-[14px] font-semibold text-(--c-white)">
                    4. Acceptable Use &amp; Service Availability
                  </h3>
                  <p>
                    PlayPool is provided “as is” without warranties of uninterrupted availability or
                    third-party stream compatibility. You agree to use the app responsibly and in
                    accordance with applicable laws in your jurisdiction.
                  </p>
                </section>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="border-t border-(--c-white)/[0.08] bg-(--c-white)/[0.025] px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pb-4">
            {blocking ? (
              <div className="space-y-3.5">
                <label className="flex cursor-pointer items-start gap-3 select-none">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => setChecked((v) => !v)}
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border transition ${
                      checked
                        ? 'border-(--c-primary) bg-(--c-primary) text-(--c-on-primary)'
                        : 'border-(--c-line)/30 bg-(--c-accent)/[0.08] text-transparent hover:border-(--c-accent)/55'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                  </button>
                  <span className="text-[12.5px] leading-snug text-(--c-sub)/85">
                    I understand PlayPool does <strong>not</strong> collect private personal data
                    and only stores my playlists, bookmarks, Up Next, watch history, and preferences
                    locally in my browser. I agree to the{' '}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        setActiveTab('privacy');
                      }}
                      className="font-semibold text-(--c-accent) hover:underline"
                    >
                      Data Privacy Policy
                    </button>{' '}
                    and{' '}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        setActiveTab('terms');
                      }}
                      className="font-semibold text-(--c-accent) hover:underline"
                    >
                      Terms &amp; Conditions
                    </button>
                    .
                  </span>
                </label>

                <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
                  <button
                    type="button"
                    onClick={handleDisagree}
                    className="inline-flex items-center justify-center rounded-full border border-(--c-red)/30 bg-(--c-red)/10 px-5 py-2.5 text-[13px] font-semibold text-(--c-red) transition hover:bg-(--c-red)/20"
                  >
                    Disagree &amp; Exit
                  </button>
                  <button
                    type="button"
                    disabled={!checked}
                    onClick={handleAgree}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-full px-6 py-2.5 text-[13px] font-semibold transition ${
                      checked
                        ? 'hig-btn-opal'
                        : 'cursor-not-allowed bg-(--c-accent)/[0.12] text-(--c-sub)/35'
                    }`}
                  >
                    <Check className="h-4 w-4" />
                    Agree &amp; Continue
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={handleRevokeFromReview}
                  className="inline-flex items-center justify-center rounded-full border border-(--c-red)/30 bg-(--c-red)/10 px-4 py-2 text-[12px] font-semibold text-(--c-red) transition hover:bg-(--c-red)/20"
                >
                  Revoke Consent &amp; Exit
                </button>
                {onCloseReview && (
                  <button
                    type="button"
                    onClick={onCloseReview}
                    className="inline-flex items-center justify-center rounded-full bg-white px-5 py-2 text-[12.5px] font-semibold text-black transition hover:bg-white/90"
                  >
                    Done
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
