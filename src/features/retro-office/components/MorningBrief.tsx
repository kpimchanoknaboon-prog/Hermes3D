"use client";

import { useCallback, useEffect, useState } from "react";

// Morning summary panel. Content lives in public/office-assets/morning.json,
// so a new summary only needs that file rewritten (no rebuild).

type BriefItem = { title: string; detail?: string; link?: string };
type BriefSection = { heading: string; items: BriefItem[] };
type Brief = {
  date: string; // YYYY-MM-DD
  dateLabel: string;
  headline: string;
  sections: BriefSection[];
};

const SEEN_KEY = "hermes3d.morningBrief.seen";

export function useMorningBrief() {
  const [brief, setBrief] = useState<Brief | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(`/office-assets/morning.json?t=${Date.now()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: Brief | null) => {
        if (!alive || !data) return;
        setBrief(data);
        try {
          if (window.localStorage.getItem(SEEN_KEY) !== data.date) setOpen(true);
        } catch {
          /* ignore */
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    try {
      if (brief) window.localStorage.setItem(SEEN_KEY, brief.date);
    } catch {
      /* ignore */
    }
  }, [brief]);

  return { brief, open, setOpen, close };
}

export function MorningBriefPanel({ brief, onClose }: { brief: Brief; onClose: () => void }) {
  return (
    <div
      className="pointer-events-auto absolute left-1/2 top-14 z-40 w-[min(560px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-xl border border-white/15 bg-[#120e08]/94 text-white shadow-2xl backdrop-blur-md"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 pb-3 pt-4">
        <div>
          <div className="text-[11px] text-white/50">{brief.dateLabel}</div>
          <div className="mt-1 text-[17px] font-semibold leading-snug text-white/95">{brief.headline}</div>
        </div>
        <button
          onClick={onClose}
          title="ปิด"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/15 text-white/60 hover:border-cyan-400/45 hover:text-cyan-100"
        >
          ×
        </button>
      </div>
      <div className="max-h-[min(62vh,560px)] overflow-y-auto px-5 pb-4 pt-2">
        {brief.sections.map((section) => (
          <div key={section.heading} className="mt-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-cyan-200/80">
              {section.heading}
            </div>
            <ol className="mt-1.5 space-y-2">
              {section.items.map((item, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="w-4 shrink-0 pt-[1px] text-right text-[12px] text-white/30">{i + 1}</span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-white/90">
                      {item.link ? (
                        <a href={item.link} target="_blank" rel="noreferrer" className="hover:text-cyan-100 hover:underline">
                          {item.title}
                        </a>
                      ) : (
                        item.title
                      )}
                    </div>
                    {item.detail ? <div className="text-[12.5px] leading-relaxed text-white/60">{item.detail}</div> : null}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </div>
  );
}
