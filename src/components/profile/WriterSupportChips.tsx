import { ReactElement } from 'react';
import { Skeleton, Tooltip } from '@mui/material';
import {
  FavoriteBorder as LikesIcon,
  VolunteerActivism as TipsIcon,
} from '@mui/icons-material';
import { useWriterSupport } from '../../hooks/useWriterSupport';
import { formatQort } from '../../utils/tipQdn';
import { ProfileChip } from './ProfileChip';

const counted = (n: number, one: string, many: string) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

const ChipPlaceholder = ({ width }: { width: number }) => (
  <Skeleton
    variant="rectangular"
    width={width}
    height={32}
    sx={{ borderRadius: 2 }}
  />
);

/** A chip that says more on hover or focus, when there is more to say. */
const SupportChip = ({
  icon,
  label,
  details,
}: {
  icon: ReactElement;
  label: string;
  details: string | null;
}) =>
  details ? (
    <Tooltip title={details} describeChild>
      <ProfileChip icon={icon} label={label} tabIndex={0} />
    </Tooltip>
  ) : (
    <ProfileChip icon={icon} label={label} />
  );

/**
 * What a writer's publications got from readers, for their page's header:
 * the likes (the writer's own don't count) and the QORT tipped on them.
 * Nothing for a name without publications, nor for a total that can't load.
 */
export const WriterSupportChips = ({ name }: { name: string }) => {
  const { publications, likes, likesState, tips, tipsState } =
    useWriterSupport(name);
  if (publications === 0) return null;

  return (
    <>
      {likesState === 'loading' ? (
        <ChipPlaceholder width={110} />
      ) : (
        likes && (
          <SupportChip
            icon={<LikesIcon />}
            label={
              likes.likes
                ? counted(likes.likes, 'like', 'likes')
                : 'No likes yet'
            }
            details={
              likes.likes
                ? `From ${counted(likes.readers, 'reader', 'readers')}`
                : null
            }
          />
        )
      )}
      {tipsState === 'loading' ? (
        <ChipPlaceholder width={150} />
      ) : (
        tips && (
          <SupportChip
            icon={<TipsIcon />}
            label={
              tips.count
                ? `${formatQort(tips.total)} QORT in tips`
                : 'No tips yet'
            }
            details={
              tips.count
                ? `${counted(tips.count, 'tip', 'tips')} from ${counted(tips.supporters, 'supporter', 'supporters')}`
                : null
            }
          />
        )
      )}
    </>
  );
};
