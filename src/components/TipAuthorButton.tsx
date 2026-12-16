import { useEffect, useState } from 'react';
import { Button, IconButton, Tooltip } from '@mui/material';
import { VolunteerActivism } from '@mui/icons-material';
import { useGlobal } from 'qapp-core';
import { nameOwner } from '../utils/tipQdn';
import { TipDialog } from './TipDialog';

const heroIconSx = {
  color: 'white',
  bgcolor: 'rgba(255, 255, 255, 0.1)',
  '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.2)' },
};

const heroButtonSx = {
  bgcolor: 'rgba(255, 255, 255, 0.2)',
  backdropFilter: 'blur(10px)',
  color: 'white',
  borderRadius: 2,
  px: { xs: 3, sm: 4 },
  py: { xs: 1.25, sm: 1.5 },
  fontSize: { xs: '0.875rem', sm: '1rem' },
  textTransform: 'none',
  fontWeight: 600,
  border: '1px solid rgba(255, 255, 255, 0.3)',
  width: { xs: '100%', sm: 'auto' },
  // Beside a full-width Subscribe button it kept shrinking until its label
  // stood one letter per line
  flexShrink: 0,
  whiteSpace: 'nowrap',
  '&:hover': {
    bgcolor: 'rgba(255, 255, 255, 0.3)',
    border: '1px solid rgba(255, 255, 255, 0.3)',
  },
};

interface TipAuthorButtonProps {
  /** The author's registered name. */
  name?: string;
  /**
   * The article being read. A tip also publishes a small record under the
   * tipper's name so it shows on the article, or without one, so it counts
   * on the writer's page.
   */
  articleIdentifier?: string;
  /** Offer to publish a comment with the tip (public articles only). */
  allowComment?: boolean;
  /**
   * `hero-icon`: round icon on a dark cover image (article header).
   * `hero-button`: labelled button on a dark cover image (profile header).
   * `inline`: labelled button on the page background (end of article).
   */
  appearance?: 'hero-icon' | 'hero-button' | 'inline';
}

export const TipAuthorButton = ({
  name,
  articleIdentifier,
  allowComment = false,
  appearance = 'inline',
}: TipAuthorButtonProps) => {
  const { auth } = useGlobal();
  const [open, setOpen] = useState(false);
  const [owner, setOwner] = useState<string | null>(null);

  const isSignedIn = !!auth?.address;
  const isOwnName = !!name && auth?.name === name;

  // The author's address, to hide the button on another name of your own
  // account. Shared with the dialog and the tip list, so it is fetched once.
  useEffect(() => {
    setOpen(false);
    setOwner(null);
    if (!name || !isSignedIn || isOwnName) return;
    let alive = true;
    nameOwner(name).then((address) => alive && setOwner(address));
    return () => {
      alive = false;
    };
  }, [name, isSignedIn, isOwnName]);

  const handleOpen = () => setOpen(true);

  // Hidden when signed out, on your own name, or when the name is owned by
  // the signed-in account under another of its names.
  if (!name || !isSignedIn || isOwnName || owner === auth?.address) {
    return null;
  }

  const label = `Tip ${name}`;

  const trigger =
    appearance === 'hero-icon' ? (
      <Tooltip title={label}>
        <IconButton aria-label={label} onClick={handleOpen} sx={heroIconSx}>
          <VolunteerActivism />
        </IconButton>
      </Tooltip>
    ) : (
      <Button
        variant={appearance === 'hero-button' ? 'contained' : 'outlined'}
        startIcon={<VolunteerActivism />}
        onClick={handleOpen}
        sx={
          appearance === 'hero-button'
            ? heroButtonSx
            : { textTransform: 'none', fontWeight: 600, borderRadius: 2 }
        }
      >
        {appearance === 'hero-button' ? 'Tip' : 'Tip the author'}
      </Button>
    );

  return (
    <>
      {trigger}
      <TipDialog
        open={open}
        onClose={() => setOpen(false)}
        name={name}
        articleIdentifier={articleIdentifier}
        allowComment={allowComment}
      />
    </>
  );
};
