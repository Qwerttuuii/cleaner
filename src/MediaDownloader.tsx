import { useState, type FormEvent } from "react";

type MediaInfo = {
  title: string;
  uploader: string;
  platform: string;
  duration: number | null;
  thumbnail: string | null;
  ext: string;
};

type VideoQuality = "original" | "1080" | "720" | "360";

const primaryBtn =
  "inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-teal-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto";
const secondaryBtn =
  "inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto";

const ALLOWED_HOSTS = [
  "tiktok.com",
  "vm.tiktok.com",
  "vt.tiktok.com",
  "instagram.com",
  "instagr.am",
  "x.com",
  "twitter.com",
  "t.co",
  "pin.it",
];

function isSupportedUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return (
      ALLOWED_HOSTS.some((d) => host === d || host.endsWith(`.${d}`)) ||
      /^(?:[a-z0-9-]+\.)?pinterest\.[a-z.]+$/.test(host)
    );
  } catch {
    return false;
  }
}

function formatDuration(seconds: number | null) {
  if (!seconds || seconds <= 0) return null;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function getDownloadFilename(header: string | null, fallbackExt: string) {
  if (header) {
    const utfMatch = /filename\*=UTF-8''([^;]+)/i.exec(header);
    if (utfMatch) return decodeURIComponent(utfMatch[1]);
    const plainMatch = /filename="?([^";]+)"?/i.exec(header);
    if (plainMatch) return plainMatch[1];
  }
  return `media.${fallbackExt || "mp4"}`;
}

export default function MediaDownloader() {
  const [url, setUrl] = useState("");
  const [stripMetadata, setStripMetadata] = useState(true);
  const [quality, setQuality] = useState<VideoQuality>("original");
  const [loadingText, setLoadingText] = useState<string | null>(null);
  const [info, setInfo] = useState<MediaInfo | null>(null);
  const [status, setStatus] = useState<{ kind: "success" | "error"; message: string } | null>(null);

  async function parseError(res: Response) {
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      return "The media service is temporarily unavailable. Please try again in a moment.";
    }
    try {
      const data = (await res.json()) as { detail?: string };
      if (data.detail) return data.detail;
    } catch {
      // ignore JSON parse failure
    }
    return "We couldn't process that link right now. Please check the URL and try again.";
  }

  async function fetchInfo() {
    if (!url.trim()) return;
    if (!isSupportedUrl(url)) {
      setStatus({
        kind: "error",
        message: "Please enter a valid TikTok, Instagram, X (Twitter), or Pinterest link.",
      });
      return;
    }

    setLoadingText("Fetching media info...");
    setStatus(null);
    setInfo(null);
    try {
      const res = await fetch("/api/media/info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, strip_metadata: stripMetadata }),
      });
      if (!res.ok) {
        setStatus({ kind: "error", message: await parseError(res) });
        return;
      }
      setInfo((await res.json()) as MediaInfo);
    } catch {
      setStatus({
        kind: "error",
        message: "The media service is temporarily unavailable. Please try again in a moment.",
      });
    } finally {
      setLoadingText(null);
    }
  }

  async function handleDownload(e: FormEvent) {
    e.preventDefault();
    if (!url.trim()) return;
    if (!isSupportedUrl(url)) {
      setStatus({
        kind: "error",
        message: "Please enter a valid TikTok, Instagram, X (Twitter), or Pinterest link.",
      });
      return;
    }

    setLoadingText("Downloading & preparing file...");
    setStatus(null);
    try {
      const res = await fetch("/api/media/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, strip_metadata: stripMetadata, quality }),
      });
      if (!res.ok) {
        setStatus({ kind: "error", message: await parseError(res) });
        return;
      }
      const blob = await res.blob();
      const filename = getDownloadFilename(
        res.headers.get("Content-Disposition"),
        info?.ext || "mp4"
      );
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setStatus({
        kind: "success",
        message: `Your download (${filename}) has started.`,
      });
    } catch {
      setStatus({
        kind: "error",
        message: "The media service is temporarily unavailable. Please try again in a moment.",
      });
    } finally {
      setLoadingText(null);
    }
  }

  const durationText = formatDuration(info?.duration ?? null);

  return (
    <section className="relative flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
      {loadingText && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-2xl bg-white/90 backdrop-blur-xs">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-teal-700" />
          <p className="text-sm font-medium text-slate-700">{loadingText}</p>
        </div>
      )}

      <div>
        <h2 className="text-base font-semibold text-slate-900">Media downloader</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Paste a public TikTok, Instagram, X, or Pinterest link to download a clean copy.
        </p>
      </div>

      <form onSubmit={handleDownload} className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <input
            type="url"
            aria-label="Media URL"
            placeholder="https://tiktok.com/... or instagram.com/... or pin.it/..."
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setStatus(null);
            }}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50/40 px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 sm:text-sm"
          />
          {url && (
            <button
              type="button"
              onClick={() => {
                setUrl("");
                setInfo(null);
                setStatus(null);
              }}
              className="min-h-[44px] cursor-pointer rounded-xl px-3 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              Clear
            </button>
          )}
        </div>

        <label className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-slate-300 bg-slate-50/40 px-3.5 py-2 text-xs text-slate-700">
          <span className="font-medium">Video quality</span>
          <select
            aria-label="Video quality"
            value={quality}
            onChange={(e) => setQuality(e.target.value as VideoQuality)}
            className="min-h-[36px] cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          >
            <option value="original">Original size</option>
            <option value="1080">1080p</option>
            <option value="720">720p</option>
            <option value="360">360p</option>
          </select>
        </label>

        <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={stripMetadata}
            onChange={(e) => setStripMetadata(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 accent-teal-700"
          />
          Strip hidden file metadata after download (recommended)
        </label>

        <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            disabled={!url.trim()}
            onClick={fetchInfo}
            className={secondaryBtn}
          >
            Preview info
          </button>
          <button type="submit" disabled={!url.trim()} className={primaryBtn}>
            Download media
          </button>
        </div>
      </form>

      {info && (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:flex-row sm:items-center">
          {info.thumbnail && (
            <img
              src={info.thumbnail}
              alt={info.title}
              className="h-24 w-full rounded-lg object-cover sm:w-36 sm:shrink-0"
            />
          )}
          <div className="min-w-0 space-y-1">
            <p className="truncate text-sm font-semibold text-slate-900">{info.title}</p>
            <p className="text-xs text-slate-600">
              {[info.platform, info.uploader, durationText].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
      )}

      {status && (
        <div
          role={status.kind === "error" ? "alert" : "status"}
          className={`rounded-xl border p-3.5 text-xs leading-relaxed sm:text-sm ${
            status.kind === "success"
              ? "border-teal-200 bg-teal-50/70 text-teal-950"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {status.message}
        </div>
      )}
    </section>
  );
}
