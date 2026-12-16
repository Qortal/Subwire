import { memo, useEffect, useRef, useState } from 'react';
import { alpha, styled } from '@mui/material/styles';
import { Box, Skeleton, Typography } from '@mui/material';
import {
  ArticleOutlined as EssayIcon,
  FavoriteBorder as LikesIcon,
  HeadphonesOutlined as EpisodeIcon,
  LockOutlined as LockIcon,
} from '@mui/icons-material';
import { useLocation, useNavigate } from 'react-router-dom';
import { LazyAvatar } from '../LazyAvatar';
import { useNearViewport } from '../../hooks/useNearViewport';
import { useFetchProfile } from '../../hooks/useFetchProfile';
import { useArticleCover } from '../../hooks/useArticleCover';
import { avatarUrl } from '../../utils/avatarUrl';
import { articlePath } from '../../utils/articlePath';
import { ensureImageDataUrl } from '../../utils/imageDataUrl';
import { keyboardLinkProps } from '../../utils/keyboardLink';
import { rememberCoverFromArticle } from '../../utils/coverThumbCache';
import type { AuthorStats, IndexedPublication } from '../../utils/searchIndex';
import type { WriterLikes } from '../../utils/writerLikes';

export const POSTERS_PER_WRITER = 3;
const BANNER_HEIGHT = 92;
const AVATAR_SIZE = 64;

const clampLines = (lines: number) => ({
  display: '-webkit-box',
  WebkitLineClamp: lines,
  WebkitBoxOrient: 'vertical' as const,
  overflow: 'hidden',
  wordBreak: 'break-word' as const,
});

/** A steady hue per name, for banners and posters without a picture */
const nameHue = (name: string) => {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(hash) % 360;
};

const fallbackGradient = (name: string, isDark: boolean) => {
  const hue = nameHue(name);
  const light = isDark ? 28 : 72;
  return `linear-gradient(135deg, hsl(${hue} 55% ${light}%) 0%, hsl(${(hue + 40) % 360} 60% ${light - 10}%) 100%)`;
};

const Tile = styled('article')(({ theme }) => ({
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  overflow: 'hidden',
  borderRadius: 16,
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor: theme.palette.background.paper,
  cursor: 'pointer',
  transition:
    'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.2s ease, border-color 0.2s ease',
  '&:hover, &:focus-visible': {
    borderColor: theme.palette.primary.main,
    transform: 'translateY(-3px)',
    boxShadow:
      theme.palette.mode === 'light'
        ? '0 12px 28px rgba(0, 0, 0, 0.10)'
        : '0 12px 28px rgba(0, 0, 0, 0.55)',
  },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
  '&:hover .writer-banner-img': { transform: 'scale(1.06)' },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
    '&:hover, &:focus-visible': { transform: 'none' },
    '&:hover .writer-banner-img': { transform: 'none' },
  },
}));

const BannerImage = styled('img')({
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  transition: 'opacity 0.4s ease, transform 0.6s ease',
});

/** Gold, silver and bronze for the first three, the theme's blue after */
const rankColors = (rank: number, primary: string) => {
  if (rank === 1) return { bg: '#F5C542', fg: '#3D2E00' };
  if (rank === 2) return { bg: '#C9D1DB', fg: '#25303B' };
  if (rank === 3) return { bg: '#D9935B', fg: '#3A1D05' };
  return { bg: alpha(primary, 0.92), fg: '#fff' };
};

const RankBadge = ({ rank }: { rank: number }) => (
  <Box
    sx={({ palette }) => {
      const { bg, fg } = rankColors(rank, palette.primary.main);
      return {
        position: 'absolute',
        top: 10,
        left: 10,
        zIndex: 1,
        px: 1,
        height: 26,
        minWidth: 34,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 13,
        bgcolor: bg,
        color: fg,
        fontSize: 13,
        fontWeight: 800,
        letterSpacing: 0.2,
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
      };
    }}
  >
    #{rank}
  </Box>
);

const Banner = ({ name, cover }: { name: string; cover?: string }) => {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  return (
    <Box
      aria-hidden
      sx={({ palette }) => ({
        position: 'relative',
        height: BANNER_HEIGHT,
        flexShrink: 0,
        overflow: 'hidden',
        background: fallbackGradient(name, palette.mode === 'dark'),
      })}
    >
      {cover && (
        <BannerImage
          className="writer-banner-img"
          src={cover}
          alt=""
          decoding="async"
          draggable={false}
          onLoad={() => setLoadedSrc(cover)}
          style={{ opacity: loadedSrc === cover ? 1 : 0 }}
        />
      )}
      {/* A soft shade so the badge and avatar stand out on any picture */}
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, rgba(0,0,0,0.18) 0%, rgba(0,0,0,0) 45%, rgba(0,0,0,0.22) 100%)',
        }}
      />
    </Box>
  );
};

/** One of the writer's publications, as a small poster with its title */
const Poster = ({ row }: { row: IndexedPublication }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const ref = useRef<HTMLDivElement>(null);
  const cover = useArticleCover(row.name, row.identifier, ref, row.size);
  useEffect(() => {
    if (cover) rememberCoverFromArticle(row, { coverImage: { src: cover } });
  }, [cover, row]);
  const open = () =>
    navigate(articlePath(row.name, row.identifier), {
      state: { from: location.pathname + location.search },
    });
  const title = row.title || 'For subscribers';
  const TypeIcon = row.kind === 'episode' ? EpisodeIcon : EssayIcon;

  return (
    <Box
      ref={ref}
      title={title}
      aria-label={`${title}, ${row.kind === 'episode' ? 'episode' : 'essay'}`}
      {...keyboardLinkProps(open)}
      onClick={(event) => {
        event.stopPropagation();
        open();
      }}
      sx={({ palette }) => ({
        position: 'relative',
        aspectRatio: '3 / 4',
        borderRadius: '10px',
        overflow: 'hidden',
        cursor: 'pointer',
        background: fallbackGradient(
          row.title || row.name,
          palette.mode === 'dark'
        ),
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.18)',
        transition: 'transform 0.2s ease, box-shadow 0.2s ease',
        '&:hover, &:focus-visible': {
          transform: 'translateY(-2px) scale(1.03)',
          boxShadow: '0 6px 14px rgba(0, 0, 0, 0.28)',
        },
        '&:focus-visible': {
          outline: `2px solid ${palette.primary.main}`,
          outlineOffset: 2,
        },
        '@media (prefers-reduced-motion: reduce)': {
          transition: 'none',
          '&:hover, &:focus-visible': { transform: 'none' },
        },
      })}
    >
      {cover ? (
        <Box
          component="img"
          src={cover}
          alt=""
          decoding="async"
          draggable={false}
          sx={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />
      ) : (
        <TypeIcon
          aria-hidden
          sx={{
            position: 'absolute',
            top: '34%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            fontSize: 28,
            color: 'rgba(255, 255, 255, 0.85)',
          }}
        />
      )}
      {row.group && (
        <LockIcon
          aria-hidden
          sx={{
            position: 'absolute',
            top: 6,
            right: 6,
            fontSize: 14,
            color: '#fff',
            filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.6))',
          }}
        />
      )}
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          px: 0.75,
          pt: 3,
          pb: 0.75,
          background:
            'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.78) 100%)',
        }}
      >
        <Typography
          sx={{
            color: '#fff',
            fontSize: 11,
            fontWeight: 600,
            lineHeight: 1.25,
            ...clampLines(2),
          }}
        >
          {title}
        </Typography>
      </Box>
    </Box>
  );
};

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

interface WriterTileProps {
  rank: number;
  author: AuthorStats;
  likes?: WriterLikes;
  /** Whether the writer has a SubWire profile (else no bio to fetch) */
  hasProfile: boolean;
  /** The writer's newest publications */
  posters: IndexedPublication[];
}

/**
 * A writer on the writers' wall: their profile banner and avatar, rank,
 * likes and publications, bio, and posters of their newest publications.
 * The profile is fetched only once the tile is near the screen.
 */
export const WriterTile = memo(function WriterTile({
  rank,
  author,
  likes,
  hasProfile,
  posters,
}: WriterTileProps) {
  const navigate = useNavigate();
  const ref = useRef<HTMLElement>(null);
  const isNear = useNearViewport(ref, hasProfile, '400px');
  const { profile, isLoading } = useFetchProfile(
    hasProfile && isNear ? author.name : ''
  );
  const isLoadingBio = hasProfile && (!isNear || isLoading);
  const bio = profile?.bio?.trim();
  const cover = ensureImageDataUrl(profile?.coverImage);
  const open = () => navigate(`/author/${encodeURIComponent(author.name)}`);

  const counts: string[] = [];
  if (author.essays) counts.push(plural(author.essays, 'essay', 'essays'));
  if (author.episodes) {
    counts.push(plural(author.episodes, 'episode', 'episodes'));
  }
  if (author.groupPosts) counts.push(`${author.groupPosts} for subscribers`);
  const likeCount = likes?.likes ?? 0;

  return (
    <Tile
      ref={ref}
      aria-label={`${author.name}, number ${rank}`}
      {...keyboardLinkProps(open)}
      onClick={open}
    >
      <RankBadge rank={rank} />
      <Banner name={author.name} cover={cover} />
      <Box
        sx={{
          px: 2,
          pb: 2,
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          minWidth: 0,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'flex-end',
            gap: 1.5,
            mt: `-${AVATAR_SIZE / 2}px`,
            mb: 1.25,
            minWidth: 0,
          }}
        >
          <LazyAvatar
            src={avatarUrl(author.name)}
            alt=""
            sx={({ palette }) => ({
              width: AVATAR_SIZE,
              height: AVATAR_SIZE,
              fontSize: 26,
              fontWeight: 700,
              flexShrink: 0,
              border: `3px solid ${palette.background.paper}`,
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.18)',
            })}
          >
            {author.name.charAt(0).toUpperCase()}
          </LazyAvatar>
          {likeCount > 0 && (
            <Box
              title={
                likes
                  ? `${plural(likes.likes, 'like', 'likes')} from ${plural(likes.readers, 'reader', 'readers')}`
                  : undefined
              }
              sx={({ palette }) => ({
                ml: 'auto',
                mb: 0.25,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.5,
                px: 1,
                height: 26,
                borderRadius: 13,
                fontSize: 13,
                fontWeight: 600,
                color: palette.mode === 'dark' ? '#ff8fa3' : palette.error.main,
                bgcolor: alpha(palette.error.main, 0.1),
                flexShrink: 0,
              })}
            >
              <LikesIcon sx={{ fontSize: 15 }} aria-hidden />
              {likeCount}
            </Box>
          )}
        </Box>
        <Typography
          variant="h6"
          component="h2"
          fontWeight={700}
          noWrap
          sx={{ fontSize: '1.05rem', lineHeight: 1.3 }}
        >
          {author.name}
        </Typography>
        <Typography variant="caption" color="text.secondary" noWrap>
          {counts.join(' · ')}
        </Typography>

        {/* Three lines, kept even when short, so the tiles line up */}
        <Box sx={{ mt: 1.25, mb: 1.75, minHeight: '4.5em', fontSize: 14 }}>
          {isLoadingBio ? (
            <>
              <Skeleton width="95%" />
              <Skeleton width="88%" />
              <Skeleton width="55%" />
            </>
          ) : bio ? (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ lineHeight: 1.5, ...clampLines(3) }}
            >
              {bio}
            </Typography>
          ) : (
            <Typography
              variant="body2"
              color="text.disabled"
              sx={{ lineHeight: 1.5, fontStyle: 'italic' }}
            >
              No bio yet.
            </Typography>
          )}
        </Box>

        <Box
          sx={{
            mt: 'auto',
            display: 'grid',
            gridTemplateColumns: `repeat(${POSTERS_PER_WRITER}, 1fr)`,
            gap: 1,
          }}
        >
          {posters.map((row) => (
            <Poster key={row.identifier} row={row} />
          ))}
        </Box>
      </Box>
    </Tile>
  );
});

/** Where a tile stands while the writers load */
export const WriterTileSkeleton = () => (
  <Box
    aria-hidden
    sx={{
      borderRadius: '16px',
      overflow: 'hidden',
      border: 1,
      borderColor: 'divider',
    }}
  >
    <Skeleton variant="rectangular" height={BANNER_HEIGHT} />
    <Box sx={{ px: 2, pb: 2 }}>
      <Skeleton
        variant="circular"
        width={AVATAR_SIZE}
        height={AVATAR_SIZE}
        sx={{ mt: `-${AVATAR_SIZE / 2}px`, mb: 1.25 }}
      />
      <Skeleton width="50%" height={26} />
      <Skeleton width="35%" />
      <Box sx={{ my: 1.5 }}>
        <Skeleton width="95%" />
        <Skeleton width="80%" />
      </Box>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: `repeat(${POSTERS_PER_WRITER}, 1fr)`,
          gap: 1,
        }}
      >
        {Array.from({ length: POSTERS_PER_WRITER }, (_, i) => (
          <Skeleton
            key={i}
            variant="rounded"
            sx={{ aspectRatio: '3 / 4', height: 'auto', borderRadius: '10px' }}
          />
        ))}
      </Box>
    </Box>
  </Box>
);
