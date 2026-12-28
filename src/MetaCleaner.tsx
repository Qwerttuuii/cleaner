import { useState, type ChangeEvent, type DragEvent } from "react";
import { removeDetails } from "./metadata";

type ResultState = {
  kind: "success" | "error";
  fileName: string;
  message: string;
  warnings: string[];
};

const SUPPORTED_EXTS = [".docx", ".xlsx", ".pptx", ".pdf", ".png", ".jpg", ".jpeg", ".webp"];

export default function MetaCleaner() {
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<ResultState | null>(null);

  async function processFile(file: File) {
    setLoading(true);
    setResult(null);
    try {
      const { blob, warnings } = await removeDetails(file);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `private-${file.name}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setResult({
        kind: "success",
        fileName: file.name,
        message: "Personal details removed. Your cleaned copy has downloaded.",
        warnings,
      });
    } catch (error) {
      setResult({
        kind: "error",
        fileName: file.name,
        message:
          error instanceof Error
            ? error.message
            : "Something went wrong while reading this file. Please try another file.",
        warnings: [],
      });
    } finally {
      setLoading(false);
    }
  }

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void processFile(file);
  }

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  }

  return (
    <section className="relative flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
      {loading && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-2xl bg-white/90 backdrop-blur-xs">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-teal-700" />
          <p className="text-sm font-medium text-slate-700">Removing personal details...</p>
        </div>
      )}

      <div>
        <h2 className="text-base font-semibold text-slate-900">Remove personal details</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Strip hidden author, camera, location, and creation metadata from Office, PDF, PNG, JPEG, or WebP files.
        </p>
      </div>

      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`flex min-h-48 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
          dragging
            ? "border-teal-600 bg-teal-50/70"
            : "border-slate-300 bg-slate-50/50 hover:border-teal-600 hover:bg-teal-50/30"
        }`}
      >
        <span className="inline-flex min-h-[40px] items-center rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-xs">
          Choose a file
        </span>
        <span className="text-xs text-slate-500">or drag and drop it here</span>
        <div className="mt-1 flex flex-wrap justify-center gap-1.5">
          {SUPPORTED_EXTS.map((ext) => (
            <span
              key={ext}
              className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-700"
            >
              {ext}
            </span>
          ))}
        </div>
        <input
          type="file"
          accept={SUPPORTED_EXTS.join(",")}
          onChange={handleChange}
          className="sr-only"
        />
      </label>

      {result && (
        <div
          role={result.kind === "error" ? "alert" : "status"}
          className={`space-y-2 rounded-xl border p-3.5 text-sm ${
            result.kind === "success"
              ? "border-teal-200 bg-teal-50/70 text-teal-950"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <p className="font-semibold">
            {result.kind === "error" ? `Couldn't clean ${result.fileName}` : result.fileName}
          </p>
          <p className="text-xs leading-relaxed sm:text-sm">{result.message}</p>
          {result.warnings.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-xs text-amber-900">
              {result.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
