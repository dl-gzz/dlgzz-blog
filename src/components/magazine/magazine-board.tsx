'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

interface MagazineIssue {
  id: string;
  issueNo: string;
  title: string;
  date: string;
  href: string;
  poster: string;
  video?: string;
}

interface FlyRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const ISSUES: MagazineIssue[] = [
  {
    id: 'no-01',
    issueNo: 'NO.01',
    title: '抖音 CLI',
    date: '2026.12',
    href: '/ai-kan/index.html',
    poster: '/ai-kan/assets/cover-douyin-cli.jpg?v=1',
    video: '/ai-kan/assets/cover-douyin-cli.mp4?v=1',
  },
];

function computeTargetCoverRect(): FlyRect {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let pageH: number;
  let pageW: number;

  if (vw <= 768) {
    pageW = Math.min(vw * 0.86, 420);
    pageH = pageW / 0.71;
  } else {
    pageH = Math.min(vh * 0.76, 760, (vw * 0.46) / 0.71);
    pageW = pageH * 0.71;
  }

  return {
    top: (vh - pageH) / 2,
    left: (vw - pageW) / 2,
    width: pageW,
    height: pageH,
  };
}

function IssueBook({
  issue,
  hidden,
  onOpen,
}: {
  issue: MagazineIssue;
  hidden: boolean;
  onOpen: (issue: MagazineIssue, rect: FlyRect) => void;
}) {
  const coverRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const handleEnter = () => {
    if (videoRef.current) {
      videoRef.current.play().catch(() => {});
    }
  };

  const handleLeave = () => {
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    if (!coverRef.current) return;
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
    const r = coverRef.current.getBoundingClientRect();
    onOpen(issue, {
      top: r.top,
      left: r.left,
      width: r.width,
      height: r.height,
    });
  };

  return (
    <a
      href={issue.href}
      onClick={handleClick}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      className={`group block w-full max-w-[300px] mx-auto focus:outline-none transition-opacity duration-300 ${
        hidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div
        ref={coverRef}
        className="relative aspect-[71/100] w-full overflow-hidden bg-white shadow-[0_18px_44px_rgba(0,0,0,0.11)] transition-transform duration-500 ease-out group-hover:-translate-y-1.5 group-hover:shadow-[0_26px_56px_rgba(0,0,0,0.15)]"
      >
        {issue.video ? (
          <video
            ref={videoRef}
            src={issue.video}
            poster={issue.poster}
            muted
            loop
            playsInline
            preload="auto"
            className="block h-full w-full object-cover"
          />
        ) : (
          <img
            src={issue.poster}
            alt={`${issue.issueNo} ${issue.title}`}
            draggable={false}
            className="block h-full w-full object-cover"
          />
        )}
      </div>

      <div className="mt-4 flex items-center justify-between text-[12px] tracking-[0.06em] text-[#86868B] transition-colors group-hover:text-[#1D1D1F]">
        <span className="font-medium">
          {issue.issueNo} · {issue.title}
        </span>
        <span className="font-mono">{issue.date}</span>
      </div>
    </a>
  );
}

export function MagazineBoard() {
  const [activeIssue, setActiveIssue] = useState<MagazineIssue | null>(null);
  const [phase, setPhase] = useState<'idle' | 'flying' | 'open' | 'closing'>('idle');
  const [flyRect, setFlyRect] = useState<FlyRect | null>(null);
  const originRectRef = useRef<FlyRect | null>(null);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  const handleOpen = useCallback((issue: MagazineIssue, startRect: FlyRect) => {
    clearTimers();
    originRectRef.current = startRect;
    setActiveIssue(issue);
    setFlyRect(startRect);
    setPhase('flying');
    document.body.style.overflow = 'hidden';

    // Next frame: glide smoothly from grid position to exact center cover rect
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setFlyRect(computeTargetCoverRect());
      });
    });

    // After calm 1.6s glide finishes, reveal the interactive magazine seamlessly in place
    const t = window.setTimeout(() => {
      setPhase('open');
    }, 1620);
    timersRef.current.push(t);
  }, []);

  const handleClose = useCallback(() => {
    if (!activeIssue || phase === 'closing') return;
    clearTimers();
    setPhase('closing');
    setFlyRect(computeTargetCoverRect());

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (originRectRef.current) {
          setFlyRect(originRectRef.current);
        }
      });
    });

    const t = window.setTimeout(() => {
      setActiveIssue(null);
      setFlyRect(null);
      setPhase('idle');
      document.body.style.overflow = '';
    }, 1350);
    timersRef.current.push(t);
  }, [activeIssue, phase]);

  useEffect(() => {
    if (!activeIssue) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeIssue, handleClose]);

  useEffect(() => {
    return () => {
      clearTimers();
      document.body.style.overflow = '';
    };
  }, []);

  return (
    <div className="min-h-[calc(100vh-4rem)] w-full bg-white">
      <div className="mx-auto max-w-5xl px-8 py-16 sm:py-24">
        <div className="grid grid-cols-1 gap-x-16 gap-y-20 sm:grid-cols-2 lg:grid-cols-3">
          {ISSUES.map((issue) => (
            <IssueBook
              key={issue.id}
              issue={issue}
              hidden={activeIssue?.id === issue.id && phase !== 'idle'}
              onOpen={handleOpen}
            />
          ))}
        </div>
      </div>

      {/* Fullscreen Pure-White Reader Overlay + Shared-Element Fly Transition */}
      {activeIssue && (
        <div className="fixed inset-0 z-[100]">
          {/* Pure white backdrop smoothly fading in/out */}
          <div
            className={`absolute inset-0 bg-white transition-opacity duration-700 ease-out ${
              phase === 'closing' ? 'opacity-0' : 'opacity-100'
            }`}
          />

          {/* Interactive Magazine iframe (pre-mounted during glide, cross-fades cleanly in place) */}
          <iframe
            src={activeIssue.href}
            title={`${activeIssue.issueNo} ${activeIssue.title}`}
            className={`absolute inset-0 h-full w-full border-0 bg-white transition-opacity duration-500 ease-out ${
              phase === 'open' ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
            }`}
          />

          {/* Flying Cover Element (calm, unhurried 1.6s shared-element glide) */}
          {flyRect && (
            <div
              style={{
                top: `${flyRect.top}px`,
                left: `${flyRect.left}px`,
                width: `${flyRect.width}px`,
                height: `${flyRect.height}px`,
                transition:
                  phase === 'closing'
                    ? 'top 1300ms cubic-bezier(0.42, 0, 0.2, 1), left 1300ms cubic-bezier(0.42, 0, 0.2, 1), width 1300ms cubic-bezier(0.42, 0, 0.2, 1), height 1300ms cubic-bezier(0.42, 0, 0.2, 1), opacity 400ms ease'
                    : 'top 1600ms cubic-bezier(0.42, 0, 0.2, 1), left 1600ms cubic-bezier(0.42, 0, 0.2, 1), width 1600ms cubic-bezier(0.42, 0, 0.2, 1), height 1600ms cubic-bezier(0.42, 0, 0.2, 1), opacity 450ms ease',
              }}
              className={`fixed overflow-hidden bg-white shadow-[0_24px_60px_rgba(0,0,0,0.14)] pointer-events-none ${
                phase === 'open' ? 'opacity-0' : 'opacity-100'
              }`}
            >
              <img
                src={activeIssue.poster}
                alt={activeIssue.title}
                draggable={false}
                className="block h-full w-full object-cover"
              />
            </div>
          )}

          {/* Minimal whisper-quiet close/back pill */}
          <button
            type="button"
            onClick={handleClose}
            className={`fixed left-6 top-6 z-[110] inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white/85 px-4 py-2 text-[13px] font-medium text-[#1D1D1F] backdrop-blur-md transition-all duration-300 hover:bg-[#F5F5F7] ${
              phase === 'open' ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2 pointer-events-none'
            }`}
          >
            <span>←</span>
            <span>返回刊物</span>
          </button>
        </div>
      )}
    </div>
  );
}
