"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BarChart3, CarFront, Ellipsis, FileText, LayoutDashboard, LogOut, Map, Megaphone, Moon, PlugZap, Sparkles, Sun, UsersRound, Wallet, type LucideIcon } from "lucide-react";

type NavigationItem = { label: string; href: string; icon: LucideIcon; shortLabel?: string };

const primary: NavigationItem[] = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard },
  { label: "Market Intelligence", shortLabel: "Market", href: "/dashboard/market-intelligence", icon: Map },
  { label: "Leads", href: "/dashboard/leads", icon: UsersRound },
  { label: "Analytics", href: "/dashboard/analytics", icon: BarChart3 },
  { label: "Stock List", href: "/dashboard/stock-list", icon: CarFront },
  { label: "Spend", href: "/dashboard/spend", icon: Wallet },
  { label: "Campaigns", href: "/dashboard/campaigns", icon: Megaphone },
  { label: "Reports", href: "/dashboard/reports", icon: FileText },
];

const secondary: NavigationItem[] = [
  { label: "Integrations", href: "/dashboard/settings/integrations", icon: PlugZap },
  { label: "AI Insights", href: "/dashboard/ai-insights", icon: Sparkles }
];

const mobileItems = primary.slice(0, 4);
const moreItems = [...primary.slice(4), ...secondary];
const isCurrent = (pathname: string, href: string) => pathname === href || (href !== "/dashboard" && pathname.startsWith(href + "/"));

function NavigationLinks({ items, pathname, compact = false, onSelect }: {
  items: NavigationItem[];
  pathname: string;
  compact?: boolean;
  onSelect?: () => void;
}) {
  return items.map(({ label, href, icon: Icon, shortLabel }) => (
    <Link
      key={href}
      className="nav-link"
      href={href}
      aria-current={isCurrent(pathname, href) ? "page" : undefined}
      aria-label={compact && shortLabel ? label : undefined}
      onClick={onSelect}
    >
      <Icon aria-hidden="true" className="nav-icon" size={18}/>
      <span>{compact && shortLabel ? shortLabel : label}</span>
    </Link>
  ));
}

export function DashboardShell({ children, email, signOut }: { children: ReactNode; email: string; signOut: () => Promise<void> }) {
  const pathname = usePathname();
  const mobileMenu = useRef<HTMLDetailsElement>(null);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem("boland-theme");
    const useDark = saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    setDark(useDark);
    document.documentElement.classList.toggle("dark", useDark);
  }, []);
  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    window.localStorage.setItem("boland-theme", next ? "dark" : "light");
  };

  function closeMobileMenu() {
    if (mobileMenu.current) mobileMenu.current.open = false;
  }

  const themeLabel = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <aside className="sidebar">
        <Link className="brand" href="/dashboard">
          <span className="brand-mark" aria-hidden="true">B</span>
          <span className="brand-copy"><strong>Boland Carlow</strong><span>Marketing Copilot</span></span>
        </Link>
        <nav aria-label="Main navigation">
          <p className="nav-label">Workspace</p>
          <div className="nav-list"><NavigationLinks items={primary} pathname={pathname}/></div>
          <p className="nav-label">Tools</p>
          <div className="nav-list"><NavigationLinks items={secondary} pathname={pathname}/></div>
        </nav>
        <div className="sidebar-footer">
          <div className="user-profile">
            <span className="user-avatar" aria-hidden="true">{email.slice(0, 1).toUpperCase()}</span>
            <p className="user-email" title={email}>{email}</p>
          </div>
          <form action={signOut}>
            <button type="submit" className="quiet-button"><LogOut aria-hidden="true" size={15}/>Sign out</button>
          </form>
        </div>
      </aside>
      <div className="main-wrap">
        <header className="topbar">
          <span className="topbar-title"><strong>Boland Carlow</strong><span>Marketing Copilot</span></span>
          <button type="button" className="theme-button" onClick={toggleTheme} aria-label={themeLabel} title={themeLabel}>
            {dark ? <Sun aria-hidden="true" size={17}/> : <Moon aria-hidden="true" size={17}/>}
          </button>
        </header>
        <main className="content" id="main-content" tabIndex={-1}>{children}</main>
      </div>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        <NavigationLinks items={mobileItems} pathname={pathname} compact onSelect={closeMobileMenu}/>
        <details ref={mobileMenu} className="mobile-more" onKeyDown={(event) => {
          if (event.key === "Escape") {
            closeMobileMenu();
            mobileMenu.current?.querySelector("summary")?.focus();
          }
        }}>
          <summary className="nav-link" data-active={moreItems.some(({ href }) => isCurrent(pathname, href))}>
            <Ellipsis aria-hidden="true" className="nav-icon" size={18}/><span>More</span>
          </summary>
          <div className="mobile-more-panel">
            <NavigationLinks items={moreItems} pathname={pathname} onSelect={closeMobileMenu}/>
            <form action={signOut}>
              <button type="submit" className="quiet-button"><LogOut aria-hidden="true" size={16}/>Sign out</button>
            </form>
          </div>
        </details>
      </nav>
    </div>
  );
}
