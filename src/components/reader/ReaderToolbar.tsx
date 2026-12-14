import { RefObject, useState } from 'react';
import { Box, Button, Collapse, Paper } from '@mui/material';
import {
  ExpandMore as ExpandMoreIcon,
  FormatListBulleted as ContentsIcon,
} from '@mui/icons-material';
import {
  scrollToHeading,
  useArticleHeadings,
} from '../../hooks/useArticleHeadings';
import { useHotkeys } from '../../hooks/useHotkeys';
import { useReaderPosition } from '../../hooks/useReaderPosition';
import { MIN_TOC_HEADINGS, TOC_RAIL_MEDIA } from './readerConstants';
import { TocList, TocRail } from './ArticleToc';

interface ReaderToolbarProps {
  /** The element that holds the rendered article HTML. */
  contentRef: RefObject<HTMLElement | null>;
  /** The rendered article HTML ('' when the body can't be shown). */
  html: string;
  /** Copies the article link, for the S shortcut. */
  onCopyLink?: () => void;
}

/**
 * Reading tools above the article body: a table of contents for long
 * articles (a collapsible block, or a side rail on wide screens), plus
 * shortcuts: J and K jump to the next and previous section, S copies the
 * link.
 */
export const ReaderToolbar = ({
  contentRef,
  html,
  onCopyLink,
}: ReaderToolbarProps) => {
  const headings = useArticleHeadings(contentRef, html);
  const hasToc = headings.length >= MIN_TOC_HEADINGS;
  const { activeIndex, inContent } = useReaderPosition(
    hasToc ? headings : [],
    contentRef
  );
  const [contentsOpen, setContentsOpen] = useState(false);

  // No single-key shortcut publishes anything (such as a like)
  useHotkeys({
    ...(hasToc && {
      j: () => {
        const next = headings[activeIndex + 1];
        if (next) scrollToHeading(next);
      },
      k: () => {
        const previous = headings[activeIndex - 1];
        if (previous) scrollToHeading(previous);
      },
    }),
    ...(onCopyLink && { s: () => onCopyLink() }),
  });

  if (!html || !hasToc) return null;

  return (
    <>
      <Box data-reader-no-print sx={{ mb: 3, [TOC_RAIL_MEDIA]: { mb: 0 } }}>
        <Box sx={{ [TOC_RAIL_MEDIA]: { display: 'none' } }}>
          <Button
            size="small"
            color="inherit"
            onClick={() => setContentsOpen((open) => !open)}
            aria-expanded={contentsOpen}
            startIcon={<ContentsIcon />}
            endIcon={
              <ExpandMoreIcon
                sx={{
                  transform: contentsOpen ? 'rotate(180deg)' : 'none',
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
            Contents · {headings.length} sections
          </Button>
          <Collapse in={contentsOpen} unmountOnExit>
            <Paper variant="outlined" sx={{ mt: 1, py: 1, borderRadius: 2 }}>
              <TocList
                headings={headings}
                activeIndex={activeIndex}
                onNavigate={() => setContentsOpen(false)}
              />
            </Paper>
          </Collapse>
        </Box>
      </Box>
      <TocRail
        headings={headings}
        activeIndex={activeIndex}
        visible={inContent}
      />
    </>
  );
};
