import { RefreshCw, Search } from 'lucide-react';
import type { LogsResponse, NavSection } from '../shared/types.ts';

interface LogsViewProps {
  data: LogsResponse | null;
  loading: boolean;
  error: string | null;
  tag: string;
  query: string;
  limit: number;
  onChangeTag: (tag: string) => void;
  onChangeQuery: (q: string) => void;
  onChangeLimit: (limit: number) => void;
  onRefresh: () => void;
  onNavigate: (section: NavSection) => void;
}

export function LogsView({
  data,
  loading,
  error,
  tag,
  query,
  limit,
  onChangeTag,
  onChangeQuery,
  onChangeLimit,
  onRefresh,
  onNavigate,
}: LogsViewProps) {
  const tags = Array.from(new Set(['all', 'scan', ...(data?.availableTags ?? [])]));

  if (loading && !data) {
    return (
      <div className="h-72 animate-pulse rounded-lg border border-[#1F2A3D] bg-[#111827]" />
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 p-6 space-y-3">
        <p className="text-sm font-semibold text-[#FCA5A5]">Unable to read event_log</p>
        <p className="text-xs text-[#E5E9F0]">{error}</p>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#172033] px-3 py-1.5 text-xs font-medium text-[#E5E9F0] hover:bg-[#1E2A42] cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  if (data && !data.available) {
    return (
      <div className="rounded-lg border border-[#1F2A3D] bg-[#111827] px-6 py-14 text-center space-y-3">
        <h2 className="text-base font-semibold text-[#E5E9F0]">
          event_log is not readable on this host
        </h2>
        <p className="mx-auto max-w-lg text-sm leading-relaxed text-[#8B98AD]">
          {data.message ?? `Expected log file at ${data.logPath}.`}
        </p>
        <div className="pt-3 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#172033] px-3.5 py-2 text-xs font-medium text-[#E5E9F0] hover:bg-[#1E2A42] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Recheck</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('setup')}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-[#0B0F17] hover:bg-[#0EA5E9] cursor-pointer"
          >
            <span>Ubuntu Setup</span>
          </button>
        </div>
      </div>
    );
  }

  const entries = data?.entries ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => onChangeQuery(e.target.value)}
              placeholder="Search log messages..."
              className="w-full rounded-md border border-[#1F2A3D] bg-[#111827] py-2 pl-9 pr-3 text-sm text-[#E5E9F0] placeholder:text-[#5B687D] focus:border-[#38BDF8] focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[#8B98AD]">
            <span>Tag</span>
            <select
              value={tag}
              onChange={(e) => onChangeTag(e.target.value)}
              className="rounded-md border border-[#1F2A3D] bg-[#111827] px-2.5 py-2 font-mono text-xs text-[#E5E9F0] focus:border-[#38BDF8] focus:outline-none"
            >
              {tags.map((item) => (
                <option key={item} value={item}>
                  {item === 'all' ? 'All tags' : `{${item}}`}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 text-xs text-[#8B98AD]">
            <span>Limit</span>
            <select
              value={limit}
              onChange={(e) => onChangeLimit(Number(e.target.value))}
              className="rounded-md border border-[#1F2A3D] bg-[#111827] px-2.5 py-2 font-mono text-xs tabular-nums text-[#E5E9F0] focus:border-[#38BDF8] focus:outline-none"
            >
              <option value={100}>100 lines</option>
              <option value={200}>200 lines</option>
              <option value={500}>500 lines</option>
            </select>
          </label>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-xs tabular-nums text-[#8B98AD]">
            {entries.length} entries · {data?.logPath}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1F2A3D] bg-[#111827] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#172033] whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-[#1F2A3D] bg-[#111827]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#1F2A3D] text-xs font-medium text-[#8B98AD]">
              <th className="px-4 py-3 whitespace-nowrap">Timestamp</th>
              <th className="px-4 py-3 whitespace-nowrap">Tag</th>
              <th className="px-4 py-3 whitespace-nowrap">Process</th>
              <th className="px-4 py-3">Message</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1F2A3D] font-mono text-xs">
            {entries.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center font-sans text-sm text-[#8B98AD]">
                  No log entries match the current filter.
                </td>
              </tr>
            ) : (
              entries.map((entry, idx) => (
                <tr key={`${entry.timestamp}-${idx}`} className="align-top hover:bg-[#172033]/50">
                  <td className="px-4 py-2.5 tabular-nums text-[#8B98AD] whitespace-nowrap">
                    {entry.timestamp || '—'}
                  </td>
                  <td className="px-4 py-2.5 text-[#38BDF8] whitespace-nowrap">
                    {`{${entry.tag}}`}
                  </td>
                  <td className="px-4 py-2.5 text-[#8B98AD] whitespace-nowrap">
                    {entry.proc || '—'}
                  </td>
                  <td className="px-4 py-2.5 text-[#E5E9F0] break-words">{entry.message}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
