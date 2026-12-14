import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  LayoutDashboard,
  Sparkles,
  Globe,
  Link2,
  ShoppingCart,
  Phone,
  Mail,
  MessageSquareWarning,
  QrCode,
  FileSearch,
  Share2,
  Briefcase,
  Coins,
  CreditCard,
  Server,
  DatabaseZap,
  Bot,
  Flag,
  Bookmark,
  History,
  FileBarChart2,
  Bell,
  Settings,
  HelpCircle,
  LogOut,
  Shield,
  ChevronDown,
  ChevronRight,
  Menu,
  X,
  Sun,
  Moon,
  Languages,
  PanelLeftClose,
  PanelLeftOpen,
  MessageCircleWarning,
  FileCheck2,
  Award,
  Monitor,
  StarHalf,
  MapPin,
  Activity,
} from 'lucide-react';
import BrandLogo from '../components/common/BrandLogo';
import { logoutUser } from '../redux/slices/authSlice';
import { toggleTheme, toggleSidebar } from '../redux/slices/themeSlice';
import { setLanguageLocal } from '../redux/slices/settingsSlice';
import { fetchNotifications, pushNotification } from '../redux/slices/notificationSlice';
import { connectSocket, disconnectSocket } from '../services/socketClient';

const NAV_CATEGORIES = [
  {
    id: 'core',
    title: 'Core & AI',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/dashboard/universal', label: 'Universal AI Scanner', icon: Sparkles },
      { to: '/dashboard/assistant', label: 'AI Security Assistant', icon: Bot },
    ],
  },
  {
    id: 'web',
    title: 'Web & Domains',
    items: [
      { to: '/dashboard/website', label: 'Website Detector', icon: Globe },
      { to: '/dashboard/link', label: 'Link Detector', icon: Link2 },
      { to: '/dashboard/domain', label: 'Domain Intelligence', icon: Server },
      { to: '/dashboard/geolocation', label: 'IP & Geo-Location', icon: MapPin },
      { to: '/dashboard/monitoring', label: 'Website Monitoring', icon: Activity },
      { to: '/dashboard/brand', label: 'Brand Impersonation', icon: Award },
      { to: '/dashboard/screenshot', label: 'Screenshot Analysis', icon: Monitor },
      { to: '/dashboard/payment', label: 'Payment Safety', icon: CreditCard },
    ],
  },
  {
    id: 'commerce',
    title: 'Shopping & Reviews',
    items: [
      { to: '/dashboard/shopping', label: 'Shopping Scam Detector', icon: ShoppingCart },
      { to: '/dashboard/reviews', label: 'Fake Review Detector', icon: StarHalf },
    ],
  },
  {
    id: 'comms',
    title: 'Messages & Identity',
    items: [
      { to: '/dashboard/phone', label: 'Phone Number Checker', icon: Phone },
      { to: '/dashboard/email', label: 'Email Scanner', icon: Mail },
      { to: '/dashboard/message', label: 'SMS & WhatsApp Scanner', icon: MessageSquareWarning },
      { to: '/dashboard/conversation', label: 'Conversation Analyzer', icon: MessageCircleWarning },
      { to: '/dashboard/breach', label: 'Data Breach Checker', icon: DatabaseZap },
    ],
  },
  {
    id: 'media',
    title: 'QR, Files & Fraud',
    items: [
      { to: '/dashboard/qr', label: 'QR Code Scanner', icon: QrCode },
      { to: '/dashboard/file', label: 'File Scanner', icon: FileSearch },
      { to: '/dashboard/document', label: 'Document Fraud', icon: FileCheck2 },
      { to: '/dashboard/social', label: 'Social Media Scanner', icon: Share2 },
      { to: '/dashboard/job', label: 'Job Scam Detector', icon: Briefcase },
      { to: '/dashboard/investment', label: 'Investment Scam Detector', icon: Coins },
    ],
  },
  {
    id: 'workspace',
    title: 'Workspace & Reports',
    items: [
      { to: '/dashboard/community', label: 'Scam Reports', icon: Flag },
      { to: '/dashboard/watchlist', label: 'Watchlist', icon: Bookmark },
      { to: '/dashboard/history', label: 'Scan History', icon: History },
      { to: '/dashboard/reports', label: 'Reports', icon: FileBarChart2 },
      { to: '/dashboard/notifications', label: 'Notifications', icon: Bell },
      { to: '/dashboard/settings', label: 'Settings', icon: Settings },
      { to: '/dashboard/help', label: 'Help Center', icon: HelpCircle },
    ],
  },
];

export default function DashboardLayout() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { i18n } = useTranslation();

  const { user } = useSelector((s) => s.auth);
  const { mode, sidebarCollapsed } = useSelector((s) => s.theme);
  const { unreadCount } = useSelector((s) => s.notifications);
  const { language } = useSelector((s) => s.settings);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );
  const [openGroups, setOpenGroups] = useState({
    core: true,
    web: true,
    commerce: true,
    comms: false,
    media: false,
    workspace: true,
  });

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    dispatch(fetchNotifications());
    const sock = connectSocket();
    const handleNewNotification = (notif) => {
      dispatch(pushNotification(notif));
      toast(notif.title, { icon: notif.severity === 'danger' ? '🚨' : '🔔' });
    };
    const handleAnnouncement = (ann) => {
      toast(ann.title, { icon: '📢' });
      dispatch(fetchNotifications());
    };
    if (sock) {
      sock.on('notification:new', handleNewNotification);
      sock.on('notification:announcement', handleAnnouncement);
    }
    const handleVisibilityRefresh = () => {
      if (!sock?.connected && typeof document !== 'undefined' && document.visibilityState === 'visible') {
        dispatch(fetchNotifications());
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityRefresh);
    }
    // Serverless notification fallback: poll silently only while Socket.IO is unavailable or disconnected
    const pollTimer = setInterval(() => {
      if (!sock?.connected && typeof document !== 'undefined' && document.visibilityState === 'visible') {
        dispatch(fetchNotifications());
      }
    }, 25000);
    return () => {
      clearInterval(pollTimer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityRefresh);
      }
      if (sock) {
        sock.off('notification:new', handleNewNotification);
        sock.off('notification:announcement', handleAnnouncement);
        disconnectSocket();
      }
    };
  }, [dispatch]);

  const toggleGroup = (id) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleLogout = async () => {
    await dispatch(logoutUser());
    toast.success('Signed out safely');
    navigate('/login');
  };

  const handleToggleLanguage = () => {
    const next = language === 'en' ? 'ur' : 'en';
    dispatch(setLanguageLocal(next));
    i18n.changeLanguage(next);
  };

  const isAdminOrMod = user?.role === 'admin' || user?.role === 'moderator';

  const SidebarContent = (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b flex items-center justify-between" style={{ borderColor: 'var(--border-subtle)' }}>
        <Link to="/dashboard" className="no-underline overflow-hidden" onClick={() => setMobileOpen(false)}>
          <BrandLogo size="sm" showTagline={!sidebarCollapsed} />
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-2 min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg hover:bg-slate-800/50 cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Dashboard Sidebar" className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
        {NAV_CATEGORIES.map((group) => {
          const isOpen = sidebarCollapsed || openGroups[group.id];
          return (
            <div key={group.id} className="space-y-1">
              {!sidebarCollapsed && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className="w-full flex items-center justify-between px-2 py-1 text-[11px] font-bold uppercase tracking-wider cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <span>{group.title}</span>
                  {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </button>
              )}
              {isOpen && (
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        onClick={() => setMobileOpen(false)}
                        title={sidebarCollapsed ? item.label : undefined}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition ${
                            isActive
                              ? 'bg-blue-600/20 text-cyan-300 border border-blue-500/40'
                              : 'hover:bg-slate-800/40 text-slate-300'
                          }`
                        }
                        style={({ isActive }) => (!isActive ? { color: 'var(--text-secondary)' } : undefined)}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </NavLink>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {isAdminOrMod && (
          <div className="pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <NavLink
              to="/dashboard/admin"
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition ${
                  isActive ? 'bg-purple-600/25 text-purple-300 border border-purple-500/40' : 'text-purple-400 hover:bg-purple-500/10'
                }`
              }
            >
              <Shield className="w-4 h-4 shrink-0" />
              {!sidebarCollapsed && <span>Admin Panel</span>}
            </NavLink>
          </div>
        )}
      </nav>

      <div className="p-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-400 hover:bg-red-500/10 transition cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!sidebarCollapsed && <span>Logout</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex" style={{ backgroundColor: 'var(--bg-midnight)', color: 'var(--text-primary)' }}>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r transition-all duration-200 sticky top-0 h-screen ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        }`}
        style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
      >
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <aside
            className="relative z-10 w-72 max-w-[85vw] h-full border-r flex flex-col"
            style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
          >
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navbar */}
        <header
          className="h-16 border-b px-4 sm:px-6 flex items-center justify-between sticky top-0 z-20 backdrop-blur-md"
          style={{ backgroundColor: 'var(--glass-bg)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border hover:bg-slate-800/40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => dispatch(toggleSidebar())}
              className="hidden lg:inline-flex p-2 rounded-lg border hover:bg-slate-800/40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
              aria-label="Toggle sidebar"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
            <span className="text-sm font-semibold hidden sm:inline">AI Website Detector</span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3">
            <button
              type="button"
              onClick={handleToggleLanguage}
              className="px-2.5 py-2 lg:py-1.5 min-h-[38px] lg:min-h-0 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
              title="Switch Language (English / Urdu)"
            >
              <Languages className="w-3.5 h-3.5 text-cyan-400" />
              <span className="uppercase">{language}</span>
            </button>

            <button
              type="button"
              onClick={() => dispatch(toggleTheme())}
              aria-label="Toggle dark/light theme"
              className="p-2.5 lg:p-2 min-h-[38px] min-w-[38px] lg:min-h-0 lg:min-w-0 inline-flex items-center justify-center rounded-lg border hover:bg-slate-800/40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {mode === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-blue-500" />}
            </button>

            <Link
              to="/dashboard/notifications"
              className="relative p-2.5 lg:p-2 min-h-[38px] min-w-[38px] lg:min-h-0 lg:min-w-0 inline-flex items-center justify-center rounded-lg border hover:bg-slate-800/40"
              style={{ borderColor: 'var(--border-subtle)' }}
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Link>

            <Link
              to="/dashboard/settings"
              className="flex items-center gap-2 pl-2 pr-3 py-1 rounded-full border hover:bg-slate-800/40"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-600 to-purple-600 text-white text-xs font-bold flex items-center justify-center">
                {(user?.firstName?.[0] || 'U').toUpperCase()}
              </div>
              <div className="hidden md:block text-left leading-tight">
                <div className="text-xs font-semibold">{user?.fullName || user?.firstName}</div>
                <div className="text-[10px] uppercase text-cyan-400">{user?.role}</div>
              </div>
            </Link>
          </div>
        </header>

        {/* Offline Status Notice */}
        {isOffline && (
          <div
            role="status"
            className="px-4 py-2 text-xs font-medium bg-amber-500/15 border-b border-amber-500/30 text-amber-200 flex items-center justify-between gap-2"
          >
            <span>
              Offline Mode: Local QR scanning and cached views stay responsive; website, geo-location, monitoring, and external threat intelligence lookups require an internet connection.
            </span>
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
