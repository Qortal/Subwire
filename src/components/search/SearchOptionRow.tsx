import { useEffect, useSyncExternalStore } from 'react';
import { Avatar, Box, Chip, Tooltip, Typography } from '@mui/material';
import {
  Article as ArticleIcon,
  LockOutlined as LockIcon,
  Podcasts as PodcastsIcon,
} from '@mui/icons-material';
import { useAtomValue } from 'jotai';
import {
  groupArticleSearchPrefixesAtom,
  groupEpisodeSearchPrefixesAtom,
  groupOwnerPrimaryNamesAtom,
} from '../../state/global/profile';
import {
  coverThumbKey,
  getCoverThumb,
  loadCoverThumb,
  subscribeCoverThumbs,
} from '../../utils/coverThumbCache';
import {
  IndexedPublication,
  PubKind,
  pubDetails,
} from '../../utils/searchIndex';
import { WriterHit, avatarUrl, writerSummary } from '../../utils/searchWriters';
import { HighlightedText } from './HighlightedText';

export function YouChip() {
  return (
    <Chip
      label="You"
      size="small"
      color="primary"
      sx={{ height: 20, fontSize: 11, fontWeight: 600 }}
    />
  );
}

interface WriterOptionProps {
  hit: WriterHit;
  tokens: string[];
  hasAvatar: boolean;
}

export function WriterOption({ hit, tokens, hasAvatar }: WriterOptionProps) {
  const known = hit.isAuthor || hit.hasProfile;
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        minWidth: 0,
        width: '100%',
      }}
    >
      <Avatar
        src={hasAvatar ? avatarUrl(hit.name) : undefined}
        alt=""
        sx={{ width: 36, height: 36, fontSize: 16 }}
      >
        {hit.name.charAt(0).toUpperCase()}
      </Avatar>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Box
          sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}
        >
          <Typography variant="body2" fontWeight={600} noWrap>
            <HighlightedText text={hit.name} tokens={tokens} />
          </Typography>
          {hit.isYou && <YouChip />}
        </Box>
        <Typography
          variant="caption"
          noWrap
          component="div"
          sx={{ color: known ? 'text.secondary' : 'text.disabled' }}
        >
          {writerSummary(hit)}
        </Typography>
      </Box>
    </Box>
  );
}

/** Gradient tile with an essay or episode icon, used when there's no cover. */
export function PubTypeTile({
  kind,
  size = 48,
}: {
  kind: PubKind;
  size?: number;
}) {
  const Icon = kind === 'episode' ? PodcastsIcon : ArticleIcon;
  return (
    <Box
      aria-hidden
      sx={(theme) => ({
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: 1.5,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#fff',
        background: `linear-gradient(135deg, ${theme.palette.primary.main}, ${theme.palette.secondary.main})`,
      })}
    >
      <Icon sx={{ fontSize: size * 0.5 }} />
    </Box>
  );
}

function useCoverThumb(row: IndexedPublication): string | undefined {
  const key = coverThumbKey(row);
  const thumb = useSyncExternalStore(subscribeCoverThumbs, () =>
    getCoverThumb(key)
  );
  useEffect(() => {
    if (!thumb) void loadCoverThumb(key);
  }, [key, thumb]);
  return thumb;
}

function PubThumb({ row }: { row: IndexedPublication }) {
  const thumb = useCoverThumb(row);
  if (!thumb) return <PubTypeTile kind={row.kind} />;
  return (
    <Box
      component="img"
      src={thumb}
      alt=""
      sx={{
        width: 48,
        height: 48,
        flexShrink: 0,
        borderRadius: 1.5,
        objectFit: 'cover',
      }}
    />
  );
}

/** "For subscribers", or "Your subscription" for a group the user is in. */
function useGroupLabel(row: IndexedPublication): string | null {
  const articlePrefixes = useAtomValue(groupArticleSearchPrefixesAtom);
  const episodePrefixes = useAtomValue(groupEpisodeSearchPrefixesAtom);
  const ownerNames = useAtomValue(groupOwnerPrimaryNamesAtom);
  if (!row.group) return null;
  // Anyone can publish under another group's prefix, so the author must also
  // be one of the owners of the user's groups. A group name is never shown.
  const prefixes = [...(articlePrefixes || []), ...(episodePrefixes || [])];
  const subscribed =
    prefixes.some((p) => row.identifier.startsWith(p)) &&
    ownerNames.includes(row.name);
  return subscribed ? 'Your subscription' : 'For subscribers';
}

interface PubOptionProps {
  row: IndexedPublication;
  tokens: string[];
}

export function PubOption({ row, tokens }: PubOptionProps) {
  const groupLabel = useGroupLabel(row);
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        minWidth: 0,
        width: '100%',
      }}
    >
      <PubThumb row={row} />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Box
          sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}
        >
          {groupLabel && (
            <Tooltip title={groupLabel}>
              <LockIcon
                aria-label={groupLabel}
                sx={{ fontSize: 16, color: 'text.secondary', flexShrink: 0 }}
              />
            </Tooltip>
          )}
          <Typography variant="body2" fontWeight={600} noWrap>
            <HighlightedText text={row.title} tokens={tokens} />
          </Typography>
        </Box>
        <Typography
          variant="caption"
          color="text.secondary"
          noWrap
          component="div"
        >
          {groupLabel ? `Subscribers · ${pubDetails(row)}` : pubDetails(row)}
        </Typography>
      </Box>
    </Box>
  );
}
