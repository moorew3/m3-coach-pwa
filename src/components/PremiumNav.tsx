import type { MouseEvent } from "react";
import { Dumbbell, HeartPulse, Home, Library, LineChart, Settings } from "lucide-react";

const sections = [
  { path: "/", name: "Home", Icon: Home },
  { path: "/v2", name: "Train", Icon: Dumbbell },
  { path: "/demo-library", name: "Exercise Library", Icon: Library },
  { path: "/progress", name: "Progress", Icon: LineChart },
  { path: "/nutrition", name: "Health", Icon: HeartPulse },
] as const;

export function PremiumNav({ current, onNavigate }: {
  current: string;
  onNavigate?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  return <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
    <nav aria-label="M3 Flex primary navigation" className="grid min-w-0 flex-1 grid-cols-5 gap-1">
      {sections.map(({path,name,Icon}) => <a key={path} href={path} aria-current={path===current?"page":undefined} onClick={onNavigate}
        className={"flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-center text-[10px] font-semibold leading-tight sm:text-xs "+(path===current?"bg-cyan-300/15 text-cyan-200":"text-white/75 hover:bg-white/5")}>
        <Icon className="size-5" aria-hidden="true"/>{name}
      </a>)}
    </nav>
    <a href="/settings" onClick={onNavigate} aria-label="Settings" className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 px-3 text-xs font-semibold text-white/70"><Settings className="size-4" aria-hidden="true"/>Settings</a>
  </div>;
}
