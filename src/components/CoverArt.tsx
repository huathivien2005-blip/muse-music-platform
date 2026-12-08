import React, { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { isMuseMediaUrl, resolveMuseMediaUrl } from '../services/mediaCache';

interface CoverArtProps {
  src: string;
  alt: string;
  title: string;
  artist?: string;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

const PALETTES: Record<string, { bg: string; accent: string }> = {
  rose: {
    bg: 'from-[#F8C8DC]/60 via-[#F3EAF5] to-[#EDE2F7]',
    accent: '#D96AA7',
  },
  violet: {
    bg: 'from-[#A78BFA]/25 via-[#F3EAF5] to-[#F8C8DC]/45',
    accent: '#8B5CF6',
  },
  plum: {
    bg: 'from-[#F0A6CA]/45 via-[#F3EAF5] to-[#E6D6F5]',
    accent: '#6D28D9',
  },
  twilight: {
    bg: 'from-[#E9D5FF]/60 via-[#F3EAF5] to-[#F8C8DC]/45',
    accent: '#8B5CF6',
  },
  berry: {
    bg: 'from-[#F8C8DC]/70 via-[#F3EAF5] to-[#F0A6CA]/45',
    accent: '#D96AA7',
  },
  lavender: {
    bg: 'from-[#A78BFA]/35 via-[#F3EAF5] to-[#E9D5FF]/55',
    accent: '#6D28D9',
  },
};

function getPaletteKey(title: string): string {
  const keys = Object.keys(PALETTES);
  let hash = 0;
  for (let i = 0; i < title.length; i += 1) {
    hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
  }
  return keys[hash % keys.length];
}

export const CoverArt: React.FC<CoverArtProps> = ({
  src,
  alt,
  title,
  artist,
  className = '',
  size = 'md',
}) => {
  const [failed, setFailed] = useState(false);
  const [resolvedSrc, setResolvedSrc] = useState<string>(() =>
    isMuseMediaUrl(src) ? '' : src
  );

  useEffect(() => {
    setFailed(false);
    if (!src || src.startsWith('svg-preset:')) {
      setResolvedSrc('');
      return;
    }
    if (!isMuseMediaUrl(src)) {
      setResolvedSrc(src);
      return;
    }

    let cancelled = false;
    setResolvedSrc('');
    void resolveMuseMediaUrl(src)
      .then((url) => {
        if (!cancelled) {
          setResolvedSrc(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [src]);

  const isSvgPreset = !src || src.startsWith('svg-preset:');
  const presetKey = src?.startsWith('svg-preset:')
    ? src.replace('svg-preset:', '')
    : getPaletteKey(title);
  const palette = PALETTES[presetKey] || PALETTES.rose;

  if (!isSvgPreset && !failed && resolvedSrc) {
    return (
      <div className={`relative overflow-hidden bg-[#F3EAF5] ${className}`}>
        <img
          src={resolvedSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
          loading="lazy"
        />
      </div>
    );
  }

  const showFullText = size !== 'sm';

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden bg-gradient-to-br ${palette.bg} p-3 ${className}`}
      aria-label={alt}
    >
      <svg
        viewBox="0 0 120 120"
        className="pointer-events-none absolute -right-6 -bottom-6 h-4/5 w-4/5 opacity-30"
        aria-hidden="true"
      >
        <circle cx="60" cy="60" r="54" fill="none" stroke={palette.accent} strokeWidth="1.5" />
        <circle cx="60" cy="60" r="42" fill="none" stroke={palette.accent} strokeWidth="1.1" />
        <circle cx="60" cy="60" r="30" fill="none" stroke={palette.accent} strokeWidth="1" />
        <circle cx="60" cy="60" r="14" fill={palette.accent} fillOpacity="0.28" />
      </svg>

      <div className="relative z-10 flex items-center justify-between text-[#6D28D9]">
        <Disc3 className={size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'} />
        {showFullText && (
          <span className="font-mono text-[10px] font-medium tracking-wider text-[#645378]">
            MUSE
          </span>
        )}
      </div>

      {showFullText && (
        <div className="relative z-10 min-w-0">
          <p className="line-clamp-2 font-display text-sm font-bold leading-tight text-[#2D1B3D]">
            {title}
          </p>
          {artist && (
            <p className="mt-1 truncate text-[11px] font-medium text-[#645378]">{artist}</p>
          )}
        </div>
      )}
    </div>
  );
};
