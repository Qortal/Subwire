import { useMemo, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Avatar,
  Box,
  Button,
  InputAdornment,
  Link,
  TextField,
  Typography,
} from '@mui/material';
import {
  Search as SearchIcon,
  VisibilityOffOutlined as HiddenIcon,
} from '@mui/icons-material';
import { useHiddenPublishers } from '../../hooks/useHiddenPublishers';
import { SettingsSection } from './SettingsSection';

// Past this many names the list gets a filter box
const FILTER_FROM = 10;

/** The publishers this account has hidden, each with Unhide. */
export const HiddenPublishersSection = ({
  canChange,
}: {
  canChange: boolean;
}) => {
  const { hidden, unhide } = useHiddenPublishers();
  const [filter, setFilter] = useState('');
  const listRef = useRef<HTMLUListElement>(null);
  const emptyRef = useRef<HTMLParagraphElement>(null);

  const showsFilter = hidden.length > FILTER_FROM;
  // A filter left over from a longer list no longer applies once the box is gone
  const filterText = showsFilter ? filter.trim() : '';

  const shown = useMemo(() => {
    const text = filterText.toLowerCase();
    return text
      ? hidden.filter((name) => name.toLowerCase().includes(text))
      : hidden;
  }, [hidden, filterText]);

  const handleUnhide = (name: string, index: number) => {
    unhide(name);
    // Focus the next row's button (or the empty note) instead of losing it
    requestAnimationFrame(() => {
      const buttons =
        listRef.current?.querySelectorAll<HTMLButtonElement>(
          'button[data-unhide]'
        ) ?? [];
      const next = buttons[Math.min(index, buttons.length - 1)];
      if (next) next.focus();
      else emptyRef.current?.focus();
    });
  };

  return (
    <SettingsSection
      id="hidden-publishers"
      title="Hidden publishers"
      icon={<HiddenIcon />}
      description="Their publications don't show in Discover, Home or search. Their pages and links still open. This isn't blocking: they aren't told."
    >
      <Box sx={{ ml: { sm: 4.5 } }}>
        {showsFilter && (
          <TextField
            size="small"
            fullWidth
            placeholder="Filter hidden publishers"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            slotProps={{
              htmlInput: { 'aria-label': 'Filter hidden publishers' },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
            }}
            sx={{ mb: 1.5, maxWidth: 360 }}
          />
        )}
        {hidden.length === 0 ? (
          <Typography
            ref={emptyRef}
            tabIndex={-1}
            variant="body2"
            color="text.secondary"
            sx={{
              py: 1.5,
              px: 1,
              mx: -1,
              borderRadius: 1,
              '&:focus': { outline: 'none' },
              '&:focus-visible': {
                outline: '2px solid',
                outlineColor: 'primary.main',
                outlineOffset: 2,
              },
            }}
          >
            {canChange
              ? "You haven't hidden anyone. To hide a publisher, open the … menu on one of their cards, their page or an article."
              : 'Sign in to hide publishers.'}
          </Typography>
        ) : shown.length === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ py: 1.5 }}>
            No hidden publisher matches “{filterText}”.
          </Typography>
        ) : (
          <Box
            component="ul"
            ref={listRef}
            sx={{ listStyle: 'none', m: 0, p: 0 }}
          >
            {shown.map((name, index) => (
              <Box
                component="li"
                key={name}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.5,
                  py: 1,
                  '& + &': { borderTop: 1, borderColor: 'divider' },
                }}
              >
                <Avatar
                  src={`/arbitrary/THUMBNAIL/${name}/qortal_avatar?async=true`}
                  alt=""
                  sx={{ width: 36, height: 36, fontSize: '0.95rem' }}
                >
                  {name.charAt(0).toUpperCase()}
                </Avatar>
                <Link
                  component={RouterLink}
                  to={`/author/${encodeURIComponent(name)}`}
                  underline="hover"
                  color="text.primary"
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {name}
                </Link>
                <Button
                  size="small"
                  variant="outlined"
                  data-unhide
                  onClick={() => handleUnhide(name, index)}
                  aria-label={`Unhide ${name}`}
                  sx={{ textTransform: 'none', fontWeight: 600, flexShrink: 0 }}
                >
                  Unhide
                </Button>
              </Box>
            ))}
          </Box>
        )}
      </Box>
    </SettingsSection>
  );
};
