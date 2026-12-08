import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { BookOpen, History, LayoutDashboard, Menu, MessageSquareText, Settings, X, AudioLines, ServerCrash } from "lucide-react";
import { cn } from "@/lib/utils";
import { useApp } from "@/lib/store";

const NAV = [
  { to: "/assistant", label: "AI Assistant", icon: MessageSquareText, end: false },
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, end: false },
  { to: "/knowledge", label: "Knowledge Base", icon: BookOpen, end: false },
  { to: "/history", label: "Conversation History", icon: History },
  { to: "/settings", label: "Settings", icon: Settings },
];

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-2">
      <div className="flex size-8 items-center justify-center rounded-lg bg-brand-600 text-white shadow-sm">
        <AudioLines className="size-4.5" />
      </div>
      <div className="leading-tight">
        <p className="text-sm font-semibold text-slate-900">DocVoice AI</p>
        <p className="text-[11px] text-slate-500">Manual Assistant</p>
      </div>
    </div>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { documents } = useApp();
  const ready = documents.filter((d) => d.status === "ready");
  const processing = documents.find((d) => !["ready", "failed"].includes(d.status));

  return (
    <div className="flex h-full flex-col gap-6 px-3 py-5">
      <Brand />
      <nav className="flex flex-col gap-0.5">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
                isActive ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
              )
            }
          >
            <Icon className="size-4" />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto rounded-xl border border-slate-200 bg-slate-50/60 p-3">
        <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Knowledge source</p>
        {processing ? (
          <p className="mt-1 truncate text-xs text-amber-700">Indexing {processing.company || processing.name}… {processing.progress}%</p>
        ) : ready.length ? (
          <p className="mt-1 truncate text-xs text-slate-700" title={ready.map((d) => d.company).join(", ")}>
            <span className="mr-1.5 inline-block size-1.5 rounded-full bg-emerald-500 align-middle" />
            {ready.length === 1
              ? ready[0].company || ready[0].name
              : (() => {
                  // One picker choice per category; global drawings ("*") are no choice of their own.
                  const choices = ready.filter((d) => !d.attachedTo).length;
                  return `${ready.length} documents · ${choices} ${choices === 1 ? "category" : "categories"}`;
                })()}
          </p>
        ) : (
          <p className="mt-1 text-xs text-slate-500">No document indexed yet</p>
        )}
        <div className="mt-2 flex gap-1">
          {["EN", "हि", "ગુ"].map((l) => (
            <span key={l} className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200">
              {l}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Layout() {
  const [open, setOpen] = useState(false);
  const { serverDown } = useApp();
  const { pathname } = useLocation();
  const fullBleed = pathname.startsWith("/assistant");

  return (
    <div className="flex h-full bg-white">
      <aside className="hidden w-60 shrink-0 border-r border-slate-200 bg-white lg:block">
        <SidebarContent />
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/20" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-slate-200 bg-white shadow-xl">
            <button className="absolute right-3 top-5 rounded-md p-1 text-slate-500 hover:bg-slate-100" onClick={() => setOpen(false)}>
              <X className="size-4" />
            </button>
            <SidebarContent onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 items-center gap-3 border-b border-slate-200 px-4 lg:hidden">
          <button className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <Brand />
        </header>

        {serverDown && (
          <div className="flex items-center gap-2 border-b border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700">
            <ServerCrash className="size-3.5" />
            Can't reach the API server. Start it with <code className="rounded bg-white px-1">cd server &amp;&amp; npm run dev</code>.
          </div>
        )}

        <main className={cn("min-h-0 flex-1", fullBleed ? "overflow-hidden" : "overflow-y-auto scrollbar-thin")}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
      </div>
      {actions}
    </div>
  );
}
