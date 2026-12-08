import React from 'react';
import {
  Compass,
  Disc,
  Home,
  Library,
  ListMusic,
  Menu,
  Mic,
  Search,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import type { AppTab, User } from '../types';

export type PageTab = AppTab;

interface NavbarProps {
  activeTab: AppTab;
  onNavigate: (tab: AppTab) => void;
  user: User | null;
  pendingModerationCount?: number;
  onOpenAuth: () => void;
  onOpenSearch: () => void;
}

const MOBILE_NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  icon: React.FC<{ className?: string }>;
  adminOnly?: boolean;
}> = [
  { id: 'home', label: 'Trang chủ', icon: Home },
  { id: 'discover', label: 'Khám phá', icon: Compass },
  { id: 'search', label: 'Tìm kiếm', icon: Search },
  { id: 'artists', label: 'Nghệ sĩ', icon: Users },
  { id: 'albums', label: 'Album', icon: Disc },
  { id: 'playlists', label: 'Playlist', icon: ListMusic },
  { id: 'podcasts', label: 'Podcast & Sách nói', icon: Mic },
  { id: 'library', label: 'Thư viện cá nhân', icon: Library },
  { id: 'profile', label: 'Hồ sơ cá nhân', icon: UserRound },
  { id: 'admin', label: 'Quản trị nội dung', icon: ShieldCheck, adminOnly: true },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onNavigate,
  user,
  pendingModerationCount = 0,
  onOpenAuth,
  onOpenSearch,
}) => {
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const handleNavClick = (tab: AppTab) => {
    onNavigate(tab);
    setMobileOpen(false);
  };

  const primaryCtaLabel = user ? `${user.displayName} (@${user.username})` : 'Đăng nhập';

  const handlePrimaryClick = () => {
    if (user) {
      onNavigate('profile');
    } else {
      onOpenAuth();
    }
  };

  const visibleMobileItems = MOBILE_NAV_ITEMS.filter(
    (item) => !item.adminOnly || user?.role === 'admin'
  );

  return (
    <header className="sticky top-0 z-30 bg-[#F3EAF5]/95 shadow-[0_8px_18px_rgba(191,166,204,0.38)] backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            className="neu-btn flex h-10 w-10 items-center justify-center rounded-2xl text-[#2D1B3D] lg:hidden"
            aria-label={mobileOpen ? 'Đóng menu trái' : 'Mở menu trái'}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={() => handleNavClick('home')}
            className="font-display text-2xl font-extrabold tracking-tight whitespace-nowrap shrink-0 rounded-2xl px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
          >
            <span className="bg-gradient-to-r from-[#6D28D9] via-[#8B5CF6] to-[#D96AA7] bg-clip-text text-transparent">
              MUSE
            </span>
          </button>
          <span className="hidden sm:inline text-xs font-medium text-[#645378]">
            Nền tảng nhạc Việt độc lập
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            className="neu-btn inline-flex h-10 items-center gap-2 rounded-2xl px-3.5 text-xs font-semibold text-[#2D1B3D] hover:text-[#6D28D9] whitespace-nowrap shrink-0"
            aria-label="Tìm kiếm nhanh bài hát, nghệ sĩ, album và podcast"
          >
            <Search className="h-3.5 w-3.5 text-[#8B5CF6]" />
            <span className="hidden sm:inline">Tìm nhanh (Ctrl+K)</span>
          </button>

          <button
            type="button"
            onClick={handlePrimaryClick}
            title={user ? `${user.displayName} (@${user.username})` : 'Đăng nhập / Đăng ký'}
            className="neu-btn-primary max-w-[230px] truncate rounded-2xl px-4 py-2.5 text-xs font-bold text-white whitespace-nowrap shrink-0"
          >
            {primaryCtaLabel}
          </button>
        </div>
      </div>

      {/* Mobile Left Drawer Menu */}
      {mobileOpen && (
        <nav
          className="bg-[#F3EAF5] px-4 py-3 shadow-[inset_0_4px_10px_rgba(191,166,204,0.35)] lg:hidden"
          aria-label="Menu điều hướng di động"
        >
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {visibleMobileItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`flex h-11 items-center justify-between gap-2 rounded-2xl px-4 text-left text-xs font-bold transition-all duration-300 ${
                    isActive
                      ? 'neu-inset text-[#6D28D9]'
                      : 'text-[#645378] hover:text-[#2D1B3D]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-[#8B5CF6]" />
                    {item.label}
                  </span>
                  {item.id === 'admin' && pendingModerationCount > 0 && (
                    <span className="font-mono text-[11px] text-[#D96AA7] tabular-nums">
                      {pendingModerationCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
};
