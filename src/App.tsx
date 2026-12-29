import { useEffect, useState } from "react";
import TextCleaner from "./TextCleaner";
import MetaCleaner from "./MetaCleaner";
import MediaDownloader from "./MediaDownloader";

const TABS = ["Clean text", "Personal details", "Media"] as const;

export default function App() {
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<number>(0);

  useEffect(() => {
    const timer = setTimeout(() => setBooting(false), 450);
    return () => clearTimeout(timer);
  }, []);

  if (booting) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 px-4 text-slate-900">
        <img
          src="/cleanerlogo.svg"
          alt="T-cleaner"
          className="-my-10 h-48 w-auto object-contain"
        />
        <p className="text-sm text-slate-500">Preparing workspace...</p>
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-teal-700" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <img
            src="/cleanerlogo.svg"
            alt="T-cleaner"
            className="-my-6 h-24 w-auto shrink-0 object-contain sm:-my-7 sm:h-28"
          />

          <nav
            aria-label="Tools"
            className="flex w-full rounded-xl bg-slate-100 p-1 sm:w-auto"
          >
            {TABS.map((label, i) => (
              <button
                key={label}
                type="button"
                onClick={() => setTab(i)}
                aria-current={tab === i ? "page" : undefined}
                className={`min-h-[38px] flex-1 cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:flex-none ${
                  tab === i
                    ? "bg-white text-teal-800 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-5 sm:py-8">
        {/* All stay mounted so switching tabs keeps your work */}
        <div hidden={tab !== 0} className="flex-1">
          <TextCleaner />
        </div>
        <div hidden={tab !== 1} className="flex-1">
          <MetaCleaner />
        </div>
        <div hidden={tab !== 2} className="flex-1">
          <MediaDownloader />
        </div>
      </main>
    </div>
  );
}
