import {
  Avatar,
  Box,
  Button,
  Container,
  Paper,
  Typography,
} from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useFetchProfile } from '../../hooks/useFetchProfile';
import { useTestIdentifiers } from '../../constants/qdn';
import { MoreFromAuthor } from './MoreFromAuthor';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

interface EndOfArticleProps {
  /** The author's name. */
  name?: string;
  /** The article being read, left out of 'More from'. */
  identifier?: string;
  /**
   * Hides Subscribe: for the author, and on group articles, where the reader
   * is either in the group already or sees the paywall's own Subscribe.
   */
  hideSubscribe?: boolean;
}

/**
 * The end of an article: who wrote it, with a way to their profile and
 * subscription, then their latest other publications.
 */
export const EndOfArticle = ({
  name,
  identifier,
  hideSubscribe,
}: EndOfArticleProps) => {
  const navigate = useNavigate();
  const { profile } = useFetchProfile(name || '');

  if (!name) return null;

  const groupId = profile?.groupId;
  const openSubscription = () => {
    if (groupId == null) return;
    qortalRequest({
      action: 'OPEN_NEW_TAB',
      qortalLink: useTestIdentifiers
        ? `qortal://APP/a-test/subscription/test-subscription-${groupId}`
        : `qortal://APP/Subscriptions/subscription/subscription-${groupId}`,
    }).catch(console.error);
  };
  const openProfile = () => navigate(`/author/${encodeURIComponent(name)}`);

  return (
    <Container
      maxWidth="lg"
      data-reader-no-print
      sx={{ bgcolor: 'background.paper', mt: -4, pb: 8 }}
    >
      <Container maxWidth="md">
        <Paper
          variant="outlined"
          sx={{
            p: { xs: 2.5, sm: 3 },
            borderRadius: 3,
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            alignItems: { xs: 'flex-start', sm: 'center' },
            gap: 2.5,
          }}
        >
          <Avatar
            src={`/arbitrary/THUMBNAIL/${encodeURIComponent(name)}/qortal_avatar?async=true`}
            alt={name}
            onClick={openProfile}
            sx={{ width: 64, height: 64, cursor: 'pointer' }}
          >
            {name.charAt(0).toUpperCase()}
          </Avatar>
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Typography variant="overline" color="text.secondary">
              Written by
            </Typography>
            <Typography
              variant="h6"
              fontWeight={700}
              onClick={openProfile}
              sx={{
                cursor: 'pointer',
                lineHeight: 1.3,
                overflowWrap: 'anywhere',
                '&:hover': { color: 'primary.main' },
              }}
            >
              {name}
            </Typography>
            {profile?.bio && (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mt: 0.75, lineHeight: 1.6, overflowWrap: 'anywhere' }}
              >
                {profile.bio}
              </Typography>
            )}
          </Box>
          <Box
            sx={{
              display: 'flex',
              flexDirection: { xs: 'row', sm: 'column' },
              gap: 1,
              flexShrink: 0,
            }}
          >
            <Button
              variant="outlined"
              onClick={openProfile}
              sx={{ textTransform: 'none', fontWeight: 600 }}
            >
              View profile
            </Button>
            {groupId != null && !hideSubscribe && (
              <Button
                variant="contained"
                onClick={openSubscription}
                sx={{ textTransform: 'none', fontWeight: 600 }}
              >
                Subscribe
              </Button>
            )}
          </Box>
        </Paper>

        <MoreFromAuthor name={name} excludeIdentifier={identifier} />
      </Container>
    </Container>
  );
};
