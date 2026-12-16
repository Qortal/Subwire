import { ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useAtom } from 'jotai';
import { Box, Button, Chip, Collapse, Typography } from '@mui/material';
import {
  AutoAwesomeOutlined as WhatsNewIcon,
  BoltOutlined as FasterIcon,
  ChatBubbleOutline as CommentsIcon,
  EditNoteOutlined as EditorIcon,
  EmojiEventsOutlined as WritersIcon,
  ExpandMore as ExpandMoreIcon,
  FavoriteBorder as LikesIcon,
  HomeOutlined as HomeIcon,
  MenuBookOutlined as ReadingIcon,
  Search as SearchIcon,
  ShareOutlined as ShareIcon,
  SwitchAccountOutlined as NamesIcon,
  TrendingUp as TrendingIcon,
  VisibilityOffOutlined as HideIcon,
  VolunteerActivismOutlined as TipIcon,
} from '@mui/icons-material';
import {
  WHATS_NEW_RELEASE,
  whatsNewSeenAtom,
} from '../../state/global/whatsNew';
import { SettingsSection } from './SettingsSection';

const ITEMS: { icon: ReactNode; text: string }[] = [
  {
    icon: <EditorIcon />,
    text: 'A visual editor that keeps the formatting you paste and saves your drafts as you write',
  },
  {
    icon: <CommentsIcon />,
    text: 'Comments under articles, shared with Torq',
  },
  { icon: <ShareIcon />, text: 'Share any article to Torq in a click' },
  {
    icon: <SearchIcon />,
    text: 'One search box for writers and publications',
  },
  {
    icon: <ReadingIcon />,
    text: 'Reading extras: contents, a progress bar, text size and more from the author',
  },
  {
    icon: <TipIcon />,
    text: 'Tip writers in QORT, add a few words if you like, and see their supporters',
  },
  {
    icon: <LikesIcon />,
    text: 'See who liked and commented, with their avatars, from any card',
  },
  {
    icon: <HomeIcon />,
    text: 'Home shows what you were reading, your drafts and every publication',
  },
  {
    icon: <TrendingIcon />,
    text: "Trending on Home, and publications sorted by what's liked or discussed",
  },
  {
    icon: <WritersIcon />,
    text: 'The top 10 writers on Home, a page of every writer, and the likes and tips each writer got',
  },
  { icon: <NamesIcon />, text: 'Avatars and a search in the name switcher' },
  {
    icon: <HideIcon />,
    text: "Hide publishers you'd rather not see in your feeds",
  },
  { icon: <FasterIcon />, text: 'Faster loading all around' },
];

/**
 * What's new in this release. Open on the first visit, and marked as seen
 * once it has been on screen; folded on later visits.
 */
export const WhatsNewSection = () => {
  const [seen, setSeen] = useAtom(whatsNewSeenAtom);
  const isNew = seen !== WHATS_NEW_RELEASE;
  // The chip stays for this visit, even once the list counts as seen
  const [wasNew] = useState(isNew);
  // Decided once, so the list doesn't fold away as it is being read
  const [open, setOpen] = useState(
    () => isNew || window.location.hash === '#whats-new'
  );
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  useEffect(() => {
    const list = listRef.current;
    if (!isNew || !open || !list) return;
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(WHATS_NEW_RELEASE);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(WHATS_NEW_RELEASE);
          observer.disconnect();
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(list);
    return () => observer.disconnect();
  }, [isNew, open, setSeen]);

  return (
    <SettingsSection
      id="whats-new"
      title="What's new"
      icon={<WhatsNewIcon />}
      description="The latest additions to SubWire"
      titleAction={
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {wasNew && (
            <Chip
              label="New"
              size="small"
              color="primary"
              sx={{ height: 22 }}
            />
          )}
          <Button
            size="small"
            color="inherit"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls={listId}
            endIcon={
              <ExpandMoreIcon
                sx={{
                  transform: open ? 'rotate(180deg)' : 'none',
                  transition: 'transform 0.2s ease',
                }}
              />
            }
            sx={{
              textTransform: 'none',
              fontWeight: 600,
              color: 'text.secondary',
              borderRadius: 2,
            }}
          >
            {open ? 'Hide' : 'Show'}
          </Button>
        </Box>
      }
    >
      <Collapse in={open} id={listId}>
        <Box
          component="ul"
          ref={listRef}
          sx={{
            listStyle: 'none',
            m: 0,
            p: 0,
            ml: { sm: 4.5 },
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
            columnGap: 3,
            rowGap: 1.25,
            pt: 0.5,
          }}
        >
          {ITEMS.map((item) => (
            <Box
              component="li"
              key={item.text}
              sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.25 }}
            >
              <Box
                aria-hidden
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  width: 30,
                  height: 30,
                  borderRadius: '50%',
                  color: 'primary.main',
                  bgcolor: 'action.hover',
                  '& svg': { fontSize: 17 },
                }}
              >
                {item.icon}
              </Box>
              <Typography variant="body2" sx={{ pt: 0.6 }}>
                {item.text}
              </Typography>
            </Box>
          ))}
        </Box>
      </Collapse>
    </SettingsSection>
  );
};
