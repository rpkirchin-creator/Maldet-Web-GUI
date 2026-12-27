import {
  Activity,
  Archive,
  CalendarClock,
  FileSearch,
  Info,
  Loader2,
  Radar,
  ScrollText,
  Server,
  Shield,
  SlidersHorizontal,
  TerminalSquare,
  X,
} from 'lucide-react';
import type { HostEnvironment, NavSection } from '../shared/types.ts';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  environment: HostEnvironment | null;
  hasRunningScan: boolean;
  externalScanCount: number;
  monitorRunning: boolean;
  onOpenWelcome: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof FileSearch;
}> = [
  { id: 'scan', label: 'Run Scan', icon: FileSearch },
  { id: 'activity', label: 'Active Scan', icon: Activity },
  { id: 'reports', label: 'Scan Reports', icon: ScrollText },
  { id: 'quarantine', label: 'Quarantine', icon: Archive },
  { id: 'monitor', label: 'Monitor & Updates', icon: Radar },
  { id: 'cron', label: 'Schedule & Cron', icon: CalendarClock },
  { id: 'config', label: 'Config & Ignores', icon: SlidersHorizontal },
  { id: 'logs', label: 'Event Log', icon: TerminalSquare },
  { id: 'setup', label: 'Ubuntu Setup', icon: Server },
];

export function Sidebar({
  activeSection,
  onSelect,
  environment,
  hasRunningScan,
  externalScanCount,
  monitorRunning,
  onOpenWelcome,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col bg-[#0D131F] border-r border-[#1F2A3D]">
      <div className="flex h-16 items-center justify-between px-5 border-b border-[#1F2A3D]">
        <div className="flex items-center gap-2.5 min-w-0">
          <Shield className="h-4.5 w-4.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
          <span className="font-[Plus_Jakarta_Sans] text-[15px] font-semibold tracking-tight text-[#E5E9F0] whitespace-nowrap truncate">
            Maldet-Web-GUI
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="md:hidden rounded-md p-1.5 text-[#8B98AD] hover:bg-[#172033] hover:text-[#E5E9F0]"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1" aria-label="Console navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`flex w-full items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-[#172033] text-[#E5E9F0]'
                  : 'text-[#8B98AD] hover:bg-[#141C2C] hover:text-[#E5E9F0]'
              }`}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#38BDF8]' : 'text-[#64748B]'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'activity' && (hasRunningScan || externalScanCount > 0) && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#38BDF8]">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  <span>{hasRunningScan ? 'Running' : `${externalScanCount} bg`}</span>
                </span>
              )}
              {item.id === 'monitor' && monitorRunning && (
                <span className="font-mono text-[11px] font-medium text-[#22C55E]">
                  Watching
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-[#1F2A3D] px-5 py-4 space-y-3">
        {environment && (
          <div className="space-y-1 text-xs">
            <div className="truncate font-mono text-[#CBD5E1]" title={environment.hostname}>
              {environment.hostname}
            </div>
            <div className="flex items-center gap-1.5 text-[#8B98AD]">
              <span
                className={
                  environment.maldetAvailable ? 'text-[#22C55E]' : 'text-[#F59E0B]'
                }
              >
                {environment.maldetAvailable ? 'maldet ready' : 'maldet missing'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {environment.maldetVersion ? `v${environment.maldetVersion}` : 'setup'}
              </span>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            onOpenWelcome();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-medium text-[#8B98AD] transition-colors hover:bg-[#172033] hover:text-[#E5E9F0] whitespace-nowrap cursor-pointer"
        >
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Host Setup &amp; Repo</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden md:block w-[240px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/65"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[260px] max-w-[82vw] h-full">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
