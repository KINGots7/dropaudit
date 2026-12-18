import { Check, Download, FileJson, FileText, Search, X } from "lucide-react";

export type FilterKey = "all" | "red" | "amber" | "green" | "info" | "unclaimed";

const FILTERS: { key: FilterKey; label: string; activeClass: string; dot?: string }[] = [
  { key: "all", label: "All", activeClass: "border-slate-400/50 bg-slate-400/15 text-slate-100" },
  { key: "red", label: "Anomalies", activeClass: "border-danger/50 bg-danger/15 text-red-300", dot: "bg-danger" },
  { key: "amber", label: "Amber", activeClass: "border-warn/50 bg-warn/15 text-amber-300", dot: "bg-warn" },
  { key: "green", label: "Verified", activeClass: "border-ok/50 bg-ok/15 text-emerald-300", dot: "bg-ok" },
  { key: "info", label: "Resolved", activeClass: "border-info/50 bg-info/15 text-cyan-300", dot: "bg-info" },
  { key: "unclaimed", label: "Unclaimed", activeClass: "border-slate-500/60 bg-slate-500/15 text-slate-300", dot: "bg-slate-500" },
];

export function Toolbar({
  search,
  onSearchChange,
  filter,
  onFilterChange,
  counts,
  showing,
  total,
  onExportCsv,
  onExportJson,
  onCopyMarkdown,
  markdownCopied,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  filter: FilterKey;
  onFilterChange: (value: FilterKey) => void;
  counts: Record<FilterKey, number>;
  showing: number;
  total: number;
  onExportCsv: () => void;
  onExportJson: () => void;
  onCopyMarkdown: () => void;
  markdownCopied: boolean;
}) {
  return (
    <section className="panel flex flex-wrap items-center gap-2 px-3 py-2.5" data-testid="toolbar">
      <div className="relative min-w-[220px] flex-1">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
          aria-hidden
        />
        <input
          type="text"
          data-testid="search-input"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search 0x address, label or status…"
          className="field !pl-8 !pr-8"
          spellCheck={false}
          autoComplete="off"
        />
        {search && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => onSearchChange("")}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-500 hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter rows">
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              data-testid={`filter-${f.key}`}
              aria-pressed={active}
              onClick={() => onFilterChange(f.key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                active
                  ? f.activeClass
                  : "border-edge bg-ink/50 text-slate-400 hover:border-edge-2 hover:text-slate-200"
              }`}
            >
              {f.dot && <span className={`h-1.5 w-1.5 rounded-full ${f.dot}`} aria-hidden />}
              {f.label}
              <span className="mono text-[10px] opacity-70">{counts[f.key]}</span>
            </button>
          );
        })}
      </div>

      <span className="mono ml-auto hidden text-[10.5px] text-slate-500 md:inline">
        {showing}/{total} rows
      </span>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          data-testid="export-csv"
          onClick={onExportCsv}
          className="inline-flex items-center gap-1.5 rounded-lg border border-edge bg-ink/60 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-edge-2 hover:text-slate-100"
        >
          <Download className="h-3.5 w-3.5" aria-hidden />
          Export CSV
        </button>
        <button
          type="button"
          data-testid="export-json"
          onClick={onExportJson}
          className="inline-flex items-center gap-1.5 rounded-lg border border-edge bg-ink/60 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-edge-2 hover:text-slate-100"
        >
          <FileJson className="h-3.5 w-3.5" aria-hidden />
          Export JSON
        </button>
        <button
          type="button"
          data-testid="export-markdown"
          onClick={onCopyMarkdown}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
            markdownCopied
              ? "border-ok/50 bg-ok/10 text-emerald-300"
              : "border-edge bg-ink/60 text-slate-300 hover:border-edge-2 hover:text-slate-100"
          }`}
        >
          {markdownCopied ? (
            <Check className="h-3.5 w-3.5" aria-hidden />
          ) : (
            <FileText className="h-3.5 w-3.5" aria-hidden />
          )}
          {markdownCopied ? "Copied!" : "Copy Markdown"}
        </button>
      </div>
    </section>
  );
}
