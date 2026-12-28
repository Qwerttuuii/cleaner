import { useEffect, useState, type ChangeEvent } from "react";
import mammoth from "mammoth";
import { scan, clean, COMMON, type Found } from "./cleaner";

type Step = "input" | "review" | "result";

const primaryBtn =
  "inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-teal-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto";
const secondaryBtn =
  "inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 active:scale-[0.99] sm:w-auto";

const STEPS: { id: Step; label: string }[] = [
  { id: "input", label: "1. Text" },
  { id: "review", label: "2. Review" },
  { id: "result", label: "3. Done" },
];

export default function App() {
  const [booting, setBooting] = useState(true);
  const [loadingText, setLoadingText] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("input");

  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [found, setFound] = useState<Found[]>([]);
  const [keep, setKeep] = useState<Set<string>>(new Set());
  const [result, setResult] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setBooting(false), 500);
    return () => clearTimeout(timer);
  }, []);

  function load(value: string, name = "") {
    setText(value);
    setFileName(name);
    setMessage("");
    setCopied(false);
  }

  function resetAll() {
    setText("");
    setFileName("");
    setFound([]);
    setKeep(new Set());
    setResult("");
    setMessage("");
    setCopied(false);
    setStep("input");
  }

  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setLoadingText("Reading file...");
    setMessage("");
    try {
      if (file.name.toLowerCase().endsWith(".docx")) {
        const arrayBuffer = await file.arrayBuffer();
        load((await mammoth.extractRawText({ arrayBuffer })).value, file.name);
      } else {
        load(await file.text(), file.name);
      }
    } catch {
      setMessage("That file couldn't be read. Try a .txt, .md, or .docx file.");
    } finally {
      setLoadingText(null);
    }
  }

  function runScan() {
    setLoadingText("Scanning text...");
    setTimeout(() => {
      const words = scan(text);
      setFound(words);
      setKeep(new Set(words.filter((f) => COMMON.has(f.word)).map((f) => f.word)));
      setCopied(false);
      setLoadingText(null);
      setStep("review");
    }, 200);
  }

  function runClean() {
    setLoadingText("Cleaning text...");
    setTimeout(() => {
      setResult(clean(text, keep));
      setCopied(false);
      setLoadingText(null);
      setStep("result");
    }, 200);
  }

  function toggle(word: string) {
    const next = new Set(keep);
    if (!next.delete(word)) next.add(word);
    setKeep(next);
  }

  function setAll(on: boolean) {
    setKeep(new Set(on ? found.map((f) => f.word) : []));
  }

  async function copyResult() {
    await navigator.clipboard.writeText(result);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function download() {
    const url = URL.createObjectURL(new Blob([result], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "cleaned.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  if (booting) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 px-4 text-slate-900">
        <img
          src="/cleanerlogo.svg"
          alt=""
          aria-hidden="true"
          className="h-36 w-36 object-contain"
        />
        <div
          role="status"
          aria-label="Preparing workspace"
          className="h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-teal-700"
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <button
            type="button"
            onClick={() => setStep("input")}
            className="flex cursor-pointer items-center gap-2.5 text-left"
          >
            <img
              src="/cleanerlogo.svg"
              alt="T-cleaner"
              className="h-23 w-23 shrink-0 object-contain"
            />
          </button>

          <nav aria-label="Steps" className="flex items-center gap-1 sm:gap-1.5">
            {STEPS.map(({ id, label }) => {
              const active = step === id;
              const reachable =
                id === "input" ||
                (id === "review" && (step === "review" || step === "result")) ||
                (id === "result" && step === "result");

              return (
                <button
                  key={id}
                  type="button"
                  disabled={!reachable}
                  onClick={() => reachable && setStep(id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-teal-700 text-white shadow-xs"
                      : reachable
                        ? "cursor-pointer text-slate-700 hover:bg-slate-100"
                        : "cursor-default text-slate-400"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-5 sm:py-8">
        <div className="relative flex-1 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
          {loadingText && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-2xl bg-white/90 backdrop-blur-xs">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-teal-700" />
              <p className="text-sm font-medium text-slate-700">{loadingText}</p>
            </div>
          )}

          {step === "input" && (
            <section className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Add your text</h2>
                  <p className="text-xs text-slate-500">
                    Paste text below or upload a .txt, .md, or .docx file.
                  </p>
                </div>
                {text && (
                  <button
                    type="button"
                    onClick={resetAll}
                    className="cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  >
                    Clear
                  </button>
                )}
              </div>

              <textarea
                id="source-text"
                aria-label="Source text"
                className="min-h-56 w-full rounded-xl border border-slate-300 bg-slate-50/40 p-3.5 text-base leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 sm:min-h-64 sm:text-sm"
                placeholder="Paste your text here..."
                value={text}
                onChange={(e) => load(e.target.value)}
              />

              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="truncate">{fileName ? `File: ${fileName}` : "No file selected"}</span>
                <span className="shrink-0">
                  {wordCount} {wordCount === 1 ? "word" : "words"} · {text.length} chars
                </span>
              </div>

              {message && (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  {message}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
                <label className={secondaryBtn}>
                  Upload file
                  <input type="file" accept=".txt,.md,.docx" onChange={upload} className="sr-only" />
                </label>

                <button
                  type="button"
                  className={primaryBtn}
                  disabled={!text.trim()}
                  onClick={runScan}
                >
                  Scan text →
                </button>
              </div>
            </section>
          )}

          {step === "review" && (
            <section className="flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Review joined words</h2>
                  <p className="text-xs text-slate-500">
                    {found.length
                      ? "Tap words to keep them joined. Unticked words get spaces."
                      : "No joined words found — click Clean text to fix dashes and stray marks."}
                  </p>
                </div>
                {found.length > 0 && (
                  <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800">
                    {keep.size} of {found.length} kept
                  </span>
                )}
              </div>

              {found.length > 0 && (
                <>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setAll(true)}
                      className="min-h-[36px] flex-1 cursor-pointer rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-200 sm:flex-none"
                    >
                      Keep all
                    </button>
                    <button
                      type="button"
                      onClick={() => setAll(false)}
                      className="min-h-[36px] flex-1 cursor-pointer rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-200 sm:flex-none"
                    >
                      Keep none
                    </button>
                  </div>

                  <ul className="grid max-h-80 grid-cols-1 gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 sm:grid-cols-2">
                    {found.map(({ word, count }) => {
                      const checked = keep.has(word);
                      return (
                        <li key={word}>
                          <label
                            className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                              checked
                                ? "border-teal-600/50 bg-teal-50 text-slate-900"
                                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggle(word)}
                                className="h-4 w-4 rounded border-slate-300 accent-teal-700"
                              />
                              <span className="truncate font-medium">{word}</span>
                            </span>
                            <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                              ×{count}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}

              <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
                <button type="button" className={secondaryBtn} onClick={() => setStep("input")}>
                  ← Back
                </button>
                <button type="button" className={primaryBtn} onClick={runClean}>
                  Clean text →
                </button>
              </div>
            </section>
          )}

          {step === "result" && (
            <section className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Your cleaned text</h2>
                  <p className="text-xs text-slate-500">{result.length} characters ready</p>
                </div>
                <button
                  type="button"
                  onClick={resetAll}
                  className="cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50"
                >
                  Start over
                </button>
              </div>

              <textarea
                aria-label="Cleaned text"
                readOnly
                value={result}
                className="min-h-56 w-full rounded-xl border border-slate-300 bg-slate-50 p-3.5 text-base leading-relaxed text-slate-900 focus:outline-none sm:min-h-64 sm:text-sm"
              />

              <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
                <button type="button" className={secondaryBtn} onClick={() => setStep("review")}>
                  ← Edit kept words
                </button>
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <button type="button" className={secondaryBtn} onClick={download}>
                    Download .txt
                  </button>
                  <button type="button" className={primaryBtn} onClick={copyResult}>
                    {copied ? "Copied!" : "Copy text"}
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
