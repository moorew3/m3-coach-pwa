import { Link } from "@tanstack/react-router";
import { Dumbbell, HeartPulse, Home, Library, LineChart } from "lucide-react";

const items = [
  { to: "/", label: "Home", icon: Home },
  { to: "/v2", label: "Train", icon: Dumbbell },
  { to: "/demo-library", label: "Exercise Library", icon: Library },
  { to: "/progress", label: "Progress", icon: LineChart },
  { to: "/nutrition", label: "Health", icon: HeartPulse },
] as const;

export function BottomNav() {
  return (
    <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur">
      <ul className="mx-auto flex max-w-lg">
        {items.map(({ to, label, icon: Icon }) => (
          <li key={to} className="min-w-0 flex-1">
            <Link to={to} activeOptions={{ exact: to === "/" }} activeProps={{ className: "text-primary" }} inactiveProps={{ className: "text-muted-foreground" }}
              className="tap-target flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-2 text-center text-[10px] font-semibold leading-tight">
              <Icon className="size-5" aria-hidden />{label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
