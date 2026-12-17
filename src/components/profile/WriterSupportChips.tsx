import { ReactElement, useState } from 'react';
import { CircularProgress, Skeleton, Tooltip } from '@mui/material';
import {
  FavoriteBorder as LikesIcon,
  Replay as RetryIcon,
  VolunteerActivism as TipsIcon,
} from '@mui/icons-material';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import { useWriterSupport } from '../../hooks/useWriterSupport';
import {
  formatQort,
  retryTipRecord,
  tipHashFn,
  tipRecordErrorMessage,
} from '../../utils/tipQdn';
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
 * What a writer got from readers, for their page's header: the likes on
 * their publications (the writer's own don't count) and the QORT tipped on
 * them and from this page. A name without publications shows only tips it
 * got; a total that can't load isn't shown.
 */
export const WriterSupportChips = ({ name }: { name: string }) => {
  const { identifierOperations } = useGlobal();
  const {
    publications,
    likes,
    likesState,
    tips,
    tipsState,
    unrecorded,
    recording,
  } = useWriterSupport(name);
  const [isRetrying, setIsRetrying] = useState(false);

  // Kept while its retry runs (the tips are then "recording"), so it keeps
  // its spinner and focus.
  const canRetry = (unrecorded.length > 0 && !recording) || isRetrying;
  const handleRetry = async () => {
    if (isRetrying || !identifierOperations) return;
    setIsRetrying(true);
    const hash = tipHashFn(identifierOperations);
    try {
      for (const tip of unrecorded) await retryTipRecord(tip, hash);
      showSuccess('Thanks! Your tip now counts on their page.');
    } catch (error) {
      showError(tipRecordErrorMessage(error, 'writer'));
    } finally {
      setIsRetrying(false);
    }
  };

  const quiet = publications === 0;
  const showTips = !quiet || (tipsState === 'ready' && !!tips?.count);

  return (
    <>
      {!quiet &&
        (likesState === 'loading' ? (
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
        ))}
      {showTips &&
        (tipsState === 'loading' ? (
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
        ))}
      {canRetry && (
        <Tooltip
          title="Your tip was paid, but the note that counts it didn't go out."
          describeChild
        >
          <ProfileChip
            icon={
              isRetrying ? (
                <CircularProgress size={14} color="inherit" />
              ) : (
                <RetryIcon />
              )
            }
            label="Count my tip"
            onClick={handleRetry}
            // Not disabled: a disabled chip would drop keyboard focus
            aria-disabled={isRetrying}
          />
        </Tooltip>
      )}
    </>
  );
};
