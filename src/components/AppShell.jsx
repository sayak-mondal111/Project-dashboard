'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Bell,
  Building2,
  CheckSquare,
  ChevronDown,
  FolderKanban,
  GitCompareArrows,
  Info,
  Layers,
  LayoutDashboard,
  LogIn,
  LogOut,
  Mail,
  Menu,
  Moon,
  PanelLeftClose,
  RefreshCw,
  Search,
  ServerCog,
  Sun,
  User,
  X,
} from 'lucide-react';

const ThemeContext = createContext({ theme: 'light' });

export function useAppTheme() {
  return useContext(ThemeContext);
}

const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || 'ProjectHub';

const NAV_ITEMS = {
  workspace: [
    { href: '/', label: 'Dashboard', icon: LayoutDashboard, match: ['/', '/dashboard'] },
    { href: '/emails', label: 'Gmail Inbox', icon: Mail, match: ['/emails'] },
    { href: '/projects', label: 'Projects', icon: FolderKanban, match: ['/projects'] },
    { href: '/clients', label: 'Clients', icon: Building2, match: ['/clients'] },
    { href: '/tasks', label: 'Tasks & Approvals', icon: CheckSquare, match: ['/tasks'] },
  ],
  insights: [
    { href: '/projects/compare', label: 'Project Comparison', icon: GitCompareArrows, match: ['/projects/compare'] },
    { href: '/reports', label: 'Reports & Export', icon: BarChart3, match: ['/reports'] },
  ],
};

function getInitials(name, email) {
  const source = (name || email || 'WA').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatSenderShort(fromHeader = '') {
  const trimmed = String(fromHeader || '').trim();
  const match = trimmed.match(/^"?([^"<]+)"?\s*<([^>]+)>$/);
  if (match) return match[1].trim() || match[2].trim();
  return trimmed.replace(/^<|>$/g, '') || 'Unknown Sender';
}

function formatNotifTime(internalDate, fallbackDate) {
  const parsed = internalDate ? new Date(internalDate) : new Date(fallbackDate);
  if (Number.isNaN(parsed.getTime())) return '';
  const now = new Date();
  if (parsed.toDateString() === now.toDateString()) {
    return parsed.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function AppShell({
  children,
  user = null,
  gmailConnected = false,
  dbConnected = false,
  searchQuery = '',
  onSearchChange,
}) {
  const pathname = usePathname();
  const router = useRouter();

  const [theme, setTheme] = useState('light');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState(null); // 'notif' | 'profile' | null
  const [localSearch, setLocalSearch] = useState(searchQuery);
  const [clientUser, setClientUser] = useState(user);
  const [clientGmailConnected, setClientGmailConnected] = useState(gmailConnected);
  const [signingOut, setSigningOut] = useState(false);

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [newMailToast, setNewMailToast] = useState(null);

  const dropdownAreaRef = useRef(null);
  const knownMailIdsRef = useRef(null);

  useEffect(() => {
    setClientUser(user);
  }, [user]);

  useEffect(() => {
    setClientGmailConnected(gmailConnected);
  }, [gmailConnected]);

  useEffect(() => {
    if (user) return;
    let active = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!active || !payload?.authenticated) return;
        setClientUser(payload.user);
        if (payload.gmail?.connected) {
          setClientGmailConnected(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    setLocalSearch(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    const savedTheme = localStorage.getItem('projecthub_theme') || 'light';
    setTheme(savedTheme);
    document.documentElement.setAttribute('data-theme', savedTheme);

    const savedCollapsed = localStorage.getItem('projecthub_sidebar_collapsed') === 'true';
    setSidebarCollapsed(savedCollapsed);
  }, []);

  useEffect(() => {
    document.body.classList.toggle('sidebar-collapsed', sidebarCollapsed);
  }, [sidebarCollapsed]);

  useEffect(() => {
    document.body.classList.toggle('sidebar-mobile-open', mobileMenuOpen);
  }, [mobileMenuOpen]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setOpenMenu(null);
  }, [pathname]);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (dropdownAreaRef.current && !dropdownAreaRef.current.contains(event.target)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
    localStorage.setItem('projecthub_theme', nextTheme);
  };

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('projecthub_sidebar_collapsed', next ? 'true' : 'false');
      return next;
    });
  };

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    if (onSearchChange) {
      onSearchChange(localSearch);
      return;
    }
    const query = localSearch.trim();
    router.push(query ? `/?q=${encodeURIComponent(query)}` : '/');
  };

  const isNavActive = (item) => {
    if (item.href === '/projects' && pathname === '/projects/compare') return false;
    return item.match.includes(pathname);
  };

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      window.location.href = '/login';
    }
  };

  const activeUser = clientUser || user;
  const isSignedIn = Boolean(activeUser?.email);
  const effectiveGmailConnected = Boolean(
    clientGmailConnected || gmailConnected || activeUser?.gmailConnected
  );
  const userName = activeUser?.name || 'Guest Session';
  const userRole = activeUser?.email || (isSignedIn ? activeUser?.role || 'Member' : 'Not Signed In');
  const userInitials = getInitials(activeUser?.name, activeUser?.email);

  const fetchNotifications = useCallback(
    async (manual = false) => {
      if (!isSignedIn || !effectiveGmailConnected) return;

      if (!manual && typeof window !== 'undefined') {
        try {
          const cachedRaw = sessionStorage.getItem('projecthub_notifs_cache');
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw);
            if (cached && Date.now() - cached.ts < 30_000) {
              setNotifications(cached.items || []);
              setUnreadCount(Number(cached.unreadCount || 0));
              if (knownMailIdsRef.current === null) {
                knownMailIdsRef.current = new Set((cached.items || []).map((i) => i.id));
              }
              return;
            }
          }
        } catch {
          // Ignore storage error
        }
      }

      if (manual) setLoadingNotifs(true);
      try {
        const res = await fetch('/api/gmail/notifications', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const items = Array.isArray(data.items) ? data.items : [];
        const nextUnread = Number(data.unreadCount || 0);
        setNotifications(items);
        setUnreadCount(nextUnread);

        try {
          sessionStorage.setItem(
            'projecthub_notifs_cache',
            JSON.stringify({ ts: Date.now(), items, unreadCount: nextUnread })
          );
        } catch {
          // Ignore storage error
        }

        if (knownMailIdsRef.current === null) {
          knownMailIdsRef.current = new Set(items.map((item) => item.id));
        } else {
          const newlyArrived = items.find((item) => !knownMailIdsRef.current.has(item.id));
          items.forEach((item) => knownMailIdsRef.current.add(item.id));
          if (newlyArrived) {
            setNewMailToast(newlyArrived);
          }
        }
      } catch {
        // Ignore transient polling errors
      } finally {
        if (manual) setLoadingNotifs(false);
      }
    },
    [isSignedIn, effectiveGmailConnected]
  );

  useEffect(() => {
    if (!isSignedIn || !effectiveGmailConnected) return undefined;
    fetchNotifications(false);

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchNotifications(false);
      }
    }, 30000);

    return () => clearInterval(timer);
  }, [isSignedIn, effectiveGmailConnected, fetchNotifications]);

  useEffect(() => {
    if (!newMailToast) return undefined;
    const hideTimer = setTimeout(() => setNewMailToast(null), 7000);
    return () => clearTimeout(hideTimer);
  }, [newMailToast]);

  return (
    <ThemeContext.Provider value={{ theme }}>
      <div className="app-shell">
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />

        <aside className="sidebar" aria-label="Main Navigation">
          <div className="sidebar-brand">
            <Link href="/" className="brand-link">
              <span className="brand-icon">
                <Layers size={18} />
              </span>
              <span className="brand-text">{APP_NAME}</span>
            </Link>
            <button
              type="button"
              className="icon-btn desktop-collapse-btn"
              onClick={toggleSidebarCollapse}
              title="Toggle sidebar"
              aria-label="Toggle sidebar"
            >
              <PanelLeftClose size={18} />
            </button>
          </div>

          <nav className="sidebar-nav">
            <span className="nav-section-label">Workspace</span>
            {NAV_ITEMS.workspace.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`nav-link ${isNavActive(item) ? 'active' : ''}`}
                >
                  <Icon size={18} />
                  <span className="nav-text">{item.label}</span>
                </Link>
              );
            })}

            <span className="nav-section-label">Insights</span>
            {NAV_ITEMS.insights.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`nav-link ${isNavActive(item) ? 'active' : ''}`}
                >
                  <Icon size={18} />
                  <span className="nav-text">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="sidebar-footer">
            <Link href="/emails" className="gmail-status-pill" title="Gmail Connection Status">
              <span className={`status-dot ${effectiveGmailConnected ? 'connected' : 'disconnected'}`} />
              <span className="gmail-status-text">
                {effectiveGmailConnected ? 'Gmail Connected' : 'Gmail Not Connected'}
              </span>
            </Link>
          </div>
        </aside>

        <div className="main-wrapper">
          <header className="topbar">
            <div className="topbar-left">
              <button
                type="button"
                className="icon-btn mobile-menu-btn"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-label="Open menu"
              >
                <Menu size={18} />
              </button>

              <form className="search-box" onSubmit={handleSearchSubmit} role="search">
                <Search size={16} />
                <input
                  type="search"
                  name="q"
                  className="search-input"
                  placeholder="Search emails, projects, clients, tasks..."
                  value={localSearch}
                  onChange={(e) => {
                    setLocalSearch(e.target.value);
                    if (onSearchChange && e.target.value === '') {
                      onSearchChange('');
                    }
                  }}
                  aria-label="Global search"
                />
              </form>
            </div>

            <div className="topbar-right" ref={dropdownAreaRef}>
              <button
                type="button"
                className="icon-btn"
                onClick={toggleTheme}
                title="Toggle Light/Dark Mode"
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              </button>

              <div className="dropdown">
                <button
                  type="button"
                  className="icon-btn notif-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    const nextState = openMenu === 'notif' ? null : 'notif';
                    setOpenMenu(nextState);
                    if (nextState === 'notif') {
                      fetchNotifications(true);
                    }
                  }}
                  title="Notifications"
                  aria-label="Notifications"
                >
                  <Bell size={18} />
                  {unreadCount > 0 ? (
                    <span className="notif-count-badge">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  ) : null}
                </button>
                <div className={`dropdown-menu notif-dropdown-menu ${openMenu === 'notif' ? 'open' : ''}`}>
                  <div className="dropdown-header notif-dropdown-header">
                    <span>
                      Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
                    </span>
                    {effectiveGmailConnected && (
                      <button
                        type="button"
                        className="notif-refresh-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          fetchNotifications(true);
                        }}
                        title="Check for new emails"
                      >
                        <RefreshCw size={13} className={loadingNotifs ? 'spin-icon' : ''} />
                      </button>
                    )}
                  </div>

                  {notifications.length > 0 ? (
                    <div className="notif-list">
                      {notifications.map((item) => (
                        <Link
                          key={item.id}
                          href={`/emails?open=${encodeURIComponent(item.id)}`}
                          className="notif-item"
                          onClick={() => setOpenMenu(null)}
                        >
                          <div className="notif-item-top">
                            <span className="notif-item-sender">
                              <span className="notif-unread-dot" />
                              {formatSenderShort(item.from)}
                            </span>
                            <span className="notif-item-time">
                              {formatNotifTime(item.internalDate, item.date)}
                            </span>
                          </div>
                          <div className="notif-item-subject">{item.subject}</div>
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <div className="dropdown-item">
                      <Mail size={16} />
                      <span>
                        {effectiveGmailConnected
                          ? loadingNotifs
                            ? 'Checking for new emails...'
                            : 'No unread Primary emails right now.'
                          : 'Connect Gmail to receive email notifications.'}
                      </span>
                    </div>
                  )}

                  <div className="notif-dropdown-footer">
                    <Info size={14} />
                    <span>
                      {dbConnected
                        ? 'Cloud database connected.'
                        : 'Live Gmail mode active.'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="dropdown">
                <button
                  type="button"
                  className="profile-trigger"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenMenu((prev) => (prev === 'profile' ? null : 'profile'));
                  }}
                  aria-label="User menu"
                >
                  <span className="avatar">{userInitials}</span>
                  <span className="profile-meta">
                    <span className="profile-name">{userName}</span>
                    <span className="profile-role">{userRole}</span>
                  </span>
                  <ChevronDown size={15} style={{ color: 'var(--text-muted)' }} />
                </button>
                <div className={`dropdown-menu ${openMenu === 'profile' ? 'open' : ''}`}>
                  <div className="dropdown-header">
                    {isSignedIn ? activeUser.email : 'Account'}
                  </div>
                  <Link href="/" className="dropdown-item">
                    <User size={16} />
                    <span>Dashboard Overview</span>
                  </Link>
                  <Link href="/emails" className="dropdown-item">
                    <Mail size={16} />
                    <span>Gmail Integration</span>
                  </Link>
                  <Link href="/env-check" className="dropdown-item">
                    <ServerCog size={16} />
                    <span>Env &amp; DB Check</span>
                  </Link>
                  {isSignedIn ? (
                    <button
                      type="button"
                      className="dropdown-item dropdown-item-btn"
                      onClick={handleLogout}
                      disabled={signingOut}
                    >
                      <LogOut size={16} />
                      <span>{signingOut ? 'Signing out...' : 'Sign Out'}</span>
                    </button>
                  ) : (
                    <Link href="/login" className="dropdown-item">
                      <LogIn size={16} />
                      <span>Sign in with Gmail</span>
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </header>

          <main className="page-content">{children}</main>
        </div>

        {newMailToast && (
          <div className="notif-toast" role="status">
            <Link
              href={`/emails?open=${encodeURIComponent(newMailToast.id)}`}
              className="notif-toast-link"
              onClick={() => setNewMailToast(null)}
            >
              <div className="notif-toast-icon">
                <Mail size={16} />
              </div>
              <div className="notif-toast-body">
                <div className="notif-toast-title">
                  New Email from {formatSenderShort(newMailToast.from)}
                </div>
                <div className="notif-toast-subject">{newMailToast.subject}</div>
              </div>
            </Link>
            <button
              type="button"
              className="notif-toast-close"
              onClick={() => setNewMailToast(null)}
              aria-label="Close notification"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </ThemeContext.Provider>
  );
}
