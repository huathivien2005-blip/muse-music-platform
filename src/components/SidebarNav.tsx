import React from 'react';
import {
  Compass,
  Disc,
  Home,
  Library,
  ListMusic,
  Mic,
  Search,
  ShieldCheck,
  Upload,
  UserRound,
  Users,
} from 'lucide-react';
import type { AppTab, User } from '../types';

interface SidebarNavProps {
  activeTab: AppTab;
  onNavigate: (tab: AppTab) => void;
  user: User | null;
  pendingModerationCount?: number;
  onOpenAuth: () => void;
  onOpenUpload: () => void;
}

interface NavEntry {
  id: AppTab;
  label: string;
  icon: React.FC<{ className?: string }>;
  adminOnly?: boolean;
}

const SIDEBAR_ITEMS: NavEntry[] = [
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

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeTab,
  onNavigate,
  user,
  pendingModerationCount = 0,
  onOpenAuth,
  onOpenUpload,
}) => {
  const visibleItems = SIDEBAR_ITEMS.filter(
    (item) => !item.adminOnly || user?.role === 'admin'
  );

  return (
    <aside
      aria-label="Thanh chức năng bên trái MUSE"
      className="hidden lg:flex lg:w-[258px] lg:shrink-0 lg:flex-col lg:gap-4"
    >
      <div className="sticky top-22 space-y-5 rounded-[32px] p-5 neu-extruded">
        <div className="px-1">
          <p className="font-display text-xs font-extrabold uppercase tracking-wider text-[#6D28D9]">
            Điều hướng MUSE
          </p>
          <p className="mt-0.5 text-[11px] text-[#645378]">
            Kho nhạc, playlist & cộng đồng độc lập
          </p>
        </div>

        <nav className="flex flex-col gap-1.5" aria-label="Danh mục trang">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex h-11 w-full items-center justify-between gap-2.5 rounded-2xl px-3.5 text-left text-xs font-bold transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] ${
                  isActive
                    ? 'neu-inset text-[#6D28D9]'
                    : 'text-[#645378] hover:text-[#2D1B3D]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-[#8B5CF6]' : 'text-[#645378]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'admin' && pendingModerationCount > 0 && (
                  <span className="font-mono text-[11px] font-extrabold text-[#D96AA7] tabular-nums shrink-0">
                    {pendingModerationCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="neu-divider" />

        <div className="space-y-2.5">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="w-full rounded-2xl p-3 text-left neu-inset transition-transform duration-300 hover:-translate-y-0.5"
              >
                <p className="truncate text-xs font-extrabold text-[#2D1B3D]">
                  {user.displayName}
                </p>
                <p className="mt-0.5 truncate font-mono text-[11px] font-semibold text-[#8B5CF6]">
                  @{user.username}
                </p>
              </button>
              <button
                type="button"
                onClick={onOpenUpload}
                className="neu-btn-primary flex h-11 w-full items-center justify-center gap-2 rounded-2xl px-4 text-xs font-bold text-white"
              >
                <Upload className="h-3.5 w-3.5" />
                Đăng bài hát mới
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="neu-btn-primary flex h-11 w-full items-center justify-center gap-2 rounded-2xl px-4 text-xs font-bold text-white"
            >
              Đăng nhập / Đăng ký
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
