import { useEffect, useState } from "react";
import TextCleaner from "./TextCleaner";
import MetaCleaner from "./MetaCleaner";
import MediaDownloader from "./MediaDownloader";

const TABS = ["Clean text", "Clean image", "Clean media"] as const;

export default function App() {
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<number>(0);
  const [menuOpen, setMenuOpen] = useState(false);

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
        <div className="relative mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <img
            src="/cleanerlogo.svg"
            alt="T-cleaner"
            className="-my-6 h-24 w-auto shrink-0 object-contain sm:-my-7 sm:h-28"
          />

          <button
            type="button"
            aria-label={menuOpen ? "Close tools menu" : "Open tools menu"}
            aria-expanded={menuOpen}
            aria-controls="tools-menu"
            onClick={() => setMenuOpen((open) => !open)}
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-xs transition hover:bg-slate-50 sm:hidden"
          >
            <span aria-hidden="true" className="flex w-5 flex-col gap-1">
              <span
                className={`h-0.5 w-full rounded-full bg-current transition ${
                  menuOpen ? "translate-y-[6px] rotate-45" : ""
                }`}
              />
              <span
                className={`h-0.5 w-full rounded-full bg-current transition ${
                  menuOpen ? "opacity-0" : ""
                }`}
              />
              <span
                className={`h-0.5 w-full rounded-full bg-current transition ${
                  menuOpen ? "-translate-y-[6px] -rotate-45" : ""
                }`}
              />
            </span>
          </button>

          <nav
            id="tools-menu"
            aria-label="Tools"
            className={`absolute top-full right-4 left-4 mt-2 flex-col rounded-xl border border-slate-200 bg-slate-100 p-1 shadow-lg sm:static sm:mt-0 sm:flex sm:w-auto sm:flex-row sm:border-0 sm:shadow-none ${
              menuOpen ? "flex" : "hidden"
            }`}
          >
            {TABS.map((label, i) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  setTab(i);
                  setMenuOpen(false);
                }}
                aria-current={tab === i ? "page" : undefined}
                className={`min-h-[44px] cursor-pointer rounded-lg px-3 py-1.5 text-left text-xs font-semibold transition sm:min-h-[38px] sm:flex-none sm:text-center ${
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
