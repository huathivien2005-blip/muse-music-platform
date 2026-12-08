import type { SongSourceType } from '../types';

export interface ParsedEmbed {
  sourceType: SongSourceType;
  embedUrl: string;
  youtubeId?: string;
}

export function extractYouTubeId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      if (parsed.pathname === '/watch') {
        const v = parsed.searchParams.get('v');
        return v && /^[a-zA-Z0-9_-]{11}$/.test(v) ? v : null;
      }
      if (parsed.pathname.startsWith('/embed/') || parsed.pathname.startsWith('/shorts/')) {
        const id = parsed.pathname.split('/')[2];
        return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function parseMusicSourceUrl(rawUrl: string, customEmbed?: string): ParsedEmbed {
  const trimmed = rawUrl.trim();
  const embedTrimmed = customEmbed?.trim() || '';

  if (!trimmed && !embedTrimmed) {
    return {
      sourceType: 'none',
      embedUrl: '',
    };
  }

  const ytId = extractYouTubeId(trimmed) || extractYouTubeId(embedTrimmed);
  if (ytId) {
    return {
      sourceType: 'youtube',
      youtubeId: ytId,
      embedUrl: `https://www.youtube.com/embed/${ytId}?enablejsapi=1&rel=0`,
    };
  }

  if (/soundcloud\.com/i.test(trimmed) || /w\.soundcloud\.com\/player/i.test(embedTrimmed)) {
    const scEmbed = embedTrimmed.includes('w.soundcloud.com/player')
      ? embedTrimmed
      : `https://w.soundcloud.com/player/?url=${encodeURIComponent(trimmed)}&color=%238b5cf6&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false`;
    return {
      sourceType: 'soundcloud',
      embedUrl: scEmbed,
    };
  }

  if (
    /\.(mp3|wav|ogg|m4a)(\?.*)?$/i.test(trimmed) ||
    trimmed.startsWith('/api/uploads/audio/') ||
    trimmed.startsWith('muse-media://')
  ) {
    return {
      sourceType: 'mp3',
      embedUrl: trimmed,
    };
  }

  if (embedTrimmed) {
    return {
      sourceType: /soundcloud/i.test(embedTrimmed) ? 'soundcloud' : 'mp3',
      embedUrl: embedTrimmed,
    };
  }

  return {
    sourceType: 'none',
    embedUrl: '',
  };
}

export function hasPlayableSource(item: {
  sourceType?: SongSourceType | string | null;
  embedUrl?: string | null;
}): boolean {
  if (!item.sourceType || item.sourceType === 'none' || item.sourceType === 'studio') {
    return false;
  }
  return Boolean(item.embedUrl && item.embedUrl.trim().length > 0);
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
