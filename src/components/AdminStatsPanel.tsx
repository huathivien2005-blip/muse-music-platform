import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Disc3,
  Eye,
  Headphones,
  Heart,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { AdminStats, User } from '../types';
import { fetchAdminStats, updateMemberRole } from '../services/api';

interface AdminStatsPanelProps {
  refreshTrigger?: number;
  currentUserId?: string;
  onMemberRoleUpdated?: (userId: string, role: User['role']) => void;
}

function formatRoleLabel(role: 'listener' | 'artist' | 'admin'): string {
  if (role === 'admin') return 'Quản trị viên';
  if (role === 'artist') return 'Nghệ sĩ độc lập';
  return 'Thành viên';
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const AdminStatsPanel: React.FC<AdminStatsPanelProps> = ({
  refreshTrigger = 0,
  currentUserId,
  onMemberRoleUpdated,
}) => {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [memberQuery, setMemberQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | User['role']>('all');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [roleNotice, setRoleNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminStats();
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải thống kê nền tảng.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats, refreshTrigger]);

  const filteredMembers = useMemo(() => {
    const list = stats?.registrations.recentUsers || [];
    const q = memberQuery.trim().toLowerCase();
    return list.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q)
      );
    });
  }, [stats, memberQuery, roleFilter]);

  const handleChangeMemberRole = async (
    member: AdminStats['registrations']['recentUsers'][number],
    nextRole: User['role']
  ) => {
    if (member.role === nextRole) return;
    setUpdatingUserId(member.id);
    setRoleNotice(null);
    try {
      await updateMemberRole(member.id, nextRole);
      setStats((prev) => {
        if (!prev) return prev;
        const updatedList = prev.registrations.recentUsers.map((u) =>
          u.id === member.id ? { ...u, role: nextRole } : u
        );
        return {
          ...prev,
          registrations: {
            ...prev.registrations,
            listenerCount: updatedList.filter((u) => u.role === 'listener').length,
            artistCount: updatedList.filter((u) => u.role === 'artist').length,
            adminCount: updatedList.filter((u) => u.role === 'admin').length,
            recentUsers: updatedList,
          },
        };
      });
      onMemberRoleUpdated?.(member.id, nextRole);
      setRoleNotice({
        type: 'ok',
        text: `Đã cập nhật vai trò "${formatRoleLabel(nextRole)}" cho ${member.displayName} (@${member.username || 'google'}).`,
      });
    } catch (err) {
      setRoleNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể phân quyền cho thành viên này.',
      });
    } finally {
      setUpdatingUserId(null);
    }
  };

  if (loading && !stats) {
    return (
      <section className="rounded-[32px] p-8 neu-extruded">
        <div className="h-6 w-56 animate-pulse rounded-xl neu-inset" />
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl neu-inset" />
          ))}
        </div>
      </section>
    );
  }

  if (error && !stats) {
    return (
      <section className="rounded-[32px] p-6 text-sm font-semibold text-rose-700 neu-inset">
        {error}
      </section>
    );
  }

  if (!stats) return null;

  const maxDailyVisitsOrPlays = Math.max(
    1,
    ...stats.visits.last7Days.map((d) => Math.max(d.visits, d.plays))
  );
  const maxGenrePlays = Math.max(
    1,
    ...stats.content.genreBreakdown.map((g) => g.plays)
  );

  return (
    <section className="space-y-7 rounded-[32px] p-6 sm:p-8 neu-extruded">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-2">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-[#6D28D9]">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl neu-inset-deep">
              <BarChart3 className="h-4 w-4 text-[#8B5CF6]" />
            </span>
            <span>Bảng điều khiển Quản trị viên</span>
          </div>
          <h2 className="mt-2 font-display text-xl font-extrabold tracking-tight text-[#2D1B3D]">
            Thống kê tích hợp nền tảng MUSE
          </h2>
          <p className="mt-0.5 text-xs text-[#645378]">
            Cập nhật lúc {formatDateTime(stats.generatedAt)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadStats()}
          disabled={loading}
          className="neu-btn inline-flex h-11 items-center gap-2 rounded-2xl px-4 text-xs font-bold text-[#2D1B3D] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-[#8B5CF6] ${loading ? 'animate-spin' : ''}`} />
          Làm mới số liệu
        </button>
      </div>

      <div className="neu-divider" />

      {/* 4 Primary KPI Cards */}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl p-5 neu-inset">
          <div className="flex items-center justify-between text-xs font-semibold text-[#645378]">
            <span>Lượt truy cập</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl neu-extruded-sm">
              <Eye className="h-4 w-4 text-[#8B5CF6]" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-[#2D1B3D] tabular-nums">
            {stats.visits.totalVisits.toLocaleString('vi-VN')}
          </p>
          <p className="mt-1 text-[11px] text-[#645378]">
            Hôm nay:{' '}
            <span className="font-mono font-bold text-[#6D28D9] tabular-nums">
              +{stats.visits.todayVisits.toLocaleString('vi-VN')}
            </span>{' '}
            lượt truy cập
          </p>
        </div>

        <div className="rounded-3xl p-5 neu-inset">
          <div className="flex items-center justify-between text-xs font-semibold text-[#645378]">
            <span>Người đăng ký</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl neu-extruded-sm">
              <Users className="h-4 w-4 text-[#D96AA7]" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-[#2D1B3D] tabular-nums">
            {stats.registrations.totalUsers.toLocaleString('vi-VN')}
          </p>
          <p className="mt-1 text-[11px] text-[#645378]">
            {stats.registrations.listenerCount} thành viên · {stats.registrations.artistCount} nghệ sĩ ·{' '}
            {stats.registrations.adminCount} quản trị
          </p>
        </div>

        <div className="rounded-3xl p-5 neu-inset">
          <div className="flex items-center justify-between text-xs font-semibold text-[#645378]">
            <span>Lượt nghe trên MUSE</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl neu-extruded-sm">
              <Headphones className="h-4 w-4 text-[#8B5CF6]" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-[#2D1B3D] tabular-nums">
            {stats.content.totalPlays.toLocaleString('vi-VN')}
          </p>
          <p className="mt-1 text-[11px] text-[#645378]">
            Hôm nay:{' '}
            <span className="font-mono font-bold text-[#6D28D9] tabular-nums">
              +{stats.content.todayPlays.toLocaleString('vi-VN')}
            </span>{' '}
            lượt phát thực tế · {stats.content.totalLikes.toLocaleString('vi-VN')} thích
          </p>
        </div>

        <div className="rounded-3xl p-5 neu-inset">
          <div className="flex items-center justify-between text-xs font-semibold text-[#645378]">
            <span>Kho nội dung MUSE</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl neu-extruded-sm">
              <Disc3 className="h-4 w-4 text-[#D96AA7]" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-[#2D1B3D] tabular-nums">
            {stats.content.totalSongs.toLocaleString('vi-VN')} bài hát
          </p>
          <p className="mt-1 text-[11px] text-[#645378]">
            {stats.content.totalPlaylists} playlist · {stats.content.totalArtists} nghệ sĩ ·{' '}
            {stats.content.originalGroupSongs} sáng tác gốc
          </p>
        </div>
      </div>

      {/* 7-Day Activity Chart */}
      <div className="rounded-3xl p-6 neu-inset">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#2D1B3D]">
              Hoạt động 7 ngày gần nhất
            </h3>
            <p className="text-xs text-[#645378]">
              Theo dõi biến động lượt truy cập, lượt nghe phát mới và tài khoản đăng ký theo ngày.
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-medium text-[#2D1B3D]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#8B5CF6]" />
              Lượt truy cập
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#F0A6CA]" />
              Lượt nghe mới
            </span>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-7 gap-2.5 sm:gap-3.5">
          {stats.visits.last7Days.map((day) => {
            const visitHeight = Math.max(
              day.visits > 0 ? 12 : 4,
              Math.round((day.visits / maxDailyVisitsOrPlays) * 100)
            );
            const playHeight = Math.max(
              day.plays > 0 ? 12 : 4,
              Math.round((day.plays / maxDailyVisitsOrPlays) * 100)
            );
            return (
              <div key={day.date} className="flex flex-col items-center">
                <div className="flex h-28 w-full items-end justify-center gap-1.5 rounded-2xl px-2 pt-2.5 pb-1.5 neu-extruded-sm">
                  <div
                    className="w-3 rounded-t-md bg-[#8B5CF6] transition-all"
                    style={{ height: `${visitHeight}%` }}
                    title={`${day.label}: ${day.visits} lượt truy cập`}
                  />
                  <div
                    className="w-3 rounded-t-md bg-[#F0A6CA] transition-all"
                    style={{ height: `${playHeight}%` }}
                    title={`${day.label}: ${day.plays} lượt nghe mới`}
                  />
                </div>
                <p className="mt-2 text-[11px] font-bold text-[#2D1B3D]">{day.label}</p>
                <p className="font-mono text-[10px] text-[#645378] tabular-nums">
                  {day.visits} / {day.plays}
                </p>
                {day.registrations > 0 && (
                  <p className="font-mono text-[10px] font-bold text-[#6D28D9] tabular-nums">
                    +{day.registrations} đk
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Genre Breakdown & Top Content */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl p-6 neu-inset">
          <h3 className="font-display text-base font-bold text-[#2D1B3D]">
            Lượt nghe theo thể loại
          </h3>
          <p className="mt-0.5 text-xs text-[#645378]">
            Tổng hợp lượt nghe thực tế phát trực tiếp trên MUSE theo từng dòng nhạc
          </p>
          <div className="mt-4 space-y-4">
            {stats.content.genreBreakdown.map((item) => {
              const pct = Math.max(4, Math.round((item.plays / maxGenrePlays) * 100));
              return (
                <div key={item.genre}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#2D1B3D]">
                      {item.genre}{' '}
                      <span className="font-normal text-[#645378]">({item.songCount} bài)</span>
                    </span>
                    <span className="font-mono font-bold text-[#2D1B3D] tabular-nums">
                      {item.plays.toLocaleString('vi-VN')} lượt
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full neu-inset-sm">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#6D28D9] via-[#8B5CF6] to-[#F0A6CA]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-3xl p-6 neu-inset">
          <h3 className="font-display text-base font-bold text-[#2D1B3D]">
            Nội dung được nghe nhiều nhất
          </h3>
          <p className="mt-0.5 text-xs text-[#645378]">
            Xếp hạng theo lượt nghe thực tế phát trực tiếp trên MUSE (không tính số liệu ngoài nền tảng)
          </p>
          {stats.content.topSongs.length === 0 ? (
            <div className="mt-4 rounded-2xl p-6 text-center text-xs leading-relaxed text-[#645378] neu-extruded-sm">
              Chưa có lượt nghe thực tế nào được ghi nhận trên MUSE. Khi người dùng phát nhạc trực tiếp trên nền tảng, bảng xếp hạng sẽ tự động cập nhật.
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {stats.content.topSongs.map((song, idx) => (
                <div
                  key={song.id}
                  className="flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 neu-extruded-sm"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-5 font-mono text-xs font-bold text-[#6D28D9] tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[#2D1B3D]">{song.title}</p>
                      <p className="truncate text-[11px] text-[#645378]">
                        {song.artistName} · {song.genre}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-right font-mono text-xs tabular-nums">
                    <span className="font-bold text-[#2D1B3D]">
                      {song.plays.toLocaleString('vi-VN')} lượt
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#645378]">
                      <Heart className="h-3 w-3 fill-[#F0A6CA] text-[#D96AA7]" />
                      {song.likes.toLocaleString('vi-VN')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Member Access & Admin Role Assignment */}
      <div className="rounded-3xl p-6 neu-inset">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#6D28D9]">
              <ShieldCheck className="h-4 w-4 text-[#8B5CF6]" />
              <span>Quản lý & Phân quyền thành viên</span>
            </div>
            <h3 className="mt-1 font-display text-base font-bold text-[#2D1B3D]">
              Phân quyền quản trị cho các thành viên ({stats.registrations.totalUsers} tài khoản)
            </h3>
            <p className="mt-0.5 text-xs text-[#645378]">
              Cấp hoặc thu hồi quyền Quản trị viên, Nghệ sĩ độc lập hoặc Thành viên cho từng tài khoản đã đăng ký.
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-[#645378] tabular-nums">
            Hôm nay: +{stats.registrations.todayRegistrations} tài khoản
          </span>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#645378]" />
            <input
              type="search"
              value={memberQuery}
              onChange={(e) => setMemberQuery(e.target.value)}
              placeholder="Tìm tên người dùng hoặc @tên tài khoản..."
              className="neu-input h-10 w-full rounded-2xl pr-3.5 pl-10 text-xs text-[#2D1B3D]"
            />
          </div>

          <div className="inline-flex flex-wrap gap-1.5 rounded-2xl p-1.5 neu-extruded-sm">
            {[
              { id: 'all', label: 'Tất cả' },
              { id: 'admin', label: 'Quản trị viên' },
              { id: 'artist', label: 'Nghệ sĩ' },
              { id: 'listener', label: 'Thành viên' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoleFilter(item.id as 'all' | User['role'])}
                className={`rounded-xl px-3 py-1.5 text-[11px] font-bold transition-all duration-300 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] ${
                  roleFilter === item.id
                    ? 'neu-inset text-[#6D28D9]'
                    : 'text-[#645378] hover:text-[#2D1B3D]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {roleNotice && (
          <div
            className={`mt-4 rounded-2xl px-4 py-3 text-xs font-semibold neu-extruded-sm ${
              roleNotice.type === 'ok' ? 'text-[#6D28D9]' : 'text-rose-700'
            }`}
          >
            {roleNotice.text}
          </div>
        )}

        {filteredMembers.length === 0 ? (
          <p className="mt-4 rounded-2xl p-4 text-xs text-[#645378] neu-extruded-sm">
            Không có tài khoản thành viên nào phù hợp với bộ lọc hiện tại.
          </p>
        ) : (
          <div className="mt-4 max-h-96 overflow-auto rounded-2xl p-4 neu-extruded-sm">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#F3EAF5]">
                <tr className="text-[#645378]">
                  <th className="py-2.5 pr-3 font-semibold">Tên người dùng</th>
                  <th className="py-2.5 pr-3 font-semibold">Tên tài khoản</th>
                  <th className="py-2.5 pr-3 font-semibold">Vai trò hiện tại</th>
                  <th className="py-2.5 text-right font-semibold">Phân quyền</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6BBE3]/45">
                {filteredMembers.map((u) => {
                  const isLocked = Boolean(u.isPrimaryAdmin || (currentUserId && u.id === currentUserId));
                  const isBusy = updatingUserId === u.id;
                  return (
                    <tr key={u.id}>
                      <td className="py-3 pr-3 font-bold text-[#2D1B3D]">{u.displayName}</td>
                      <td className="py-3 pr-3 font-mono text-[11px] font-semibold text-[#8B5CF6]">
                        @{u.username || 'google'}
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`text-[11px] font-bold ${
                            u.role === 'admin'
                              ? 'text-[#6D28D9]'
                              : u.role === 'artist'
                                ? 'text-[#D96AA7]'
                                : 'text-[#645378]'
                          }`}
                        >
                          {formatRoleLabel(u.role)}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        {isLocked ? (
                          <span className="text-[11px] font-semibold text-[#645378]">
                            {u.isPrimaryAdmin ? 'Quản trị gốc' : 'Tài khoản hiện tại'}
                          </span>
                        ) : (
                          <select
                            aria-label={`Phân quyền cho ${u.displayName}`}
                            disabled={isBusy}
                            value={u.role}
                            onChange={(e) =>
                              void handleChangeMemberRole(u, e.target.value as User['role'])
                            }
                            className="neu-input h-9 rounded-xl px-3 text-[11px] font-semibold text-[#2D1B3D] disabled:opacity-60"
                          >
                            <option value="listener">Thành viên</option>
                            <option value="artist">Nghệ sĩ độc lập</option>
                            <option value="admin">Quản trị viên</option>
                          </select>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
