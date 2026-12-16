import { RefObject, useRef, useState } from 'react';
import { Box, Button, Collapse, Paper } from '@mui/material';
import {
  ExpandMore as ExpandMoreIcon,
  FormatListBulleted as ContentsIcon,
} from '@mui/icons-material';
import {
  ArticleHeading,
  scrollToHeading,
  useArticleHeadings,
} from '../../hooks/useArticleHeadings';
import { useHotkeys } from '../../hooks/useHotkeys';
import { useReaderPosition } from '../../hooks/useReaderPosition';
import { MIN_TOC_HEADINGS, TOC_RAIL_MEDIA } from './readerConstants';
import { TocList, TocRail } from './ArticleToc';
import { ImageLightbox } from './ImageLightbox';
import { ReaderPrintStyles } from './ReaderPrintStyles';
import { TextSizeControl } from './TextSizeControl';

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
 * articles (a collapsible block, or a side rail on wide screens), the text
 * size, full-screen images, print styles, and shortcuts: J and K jump to
 * the next and previous section, S copies the link.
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
  // The section chosen in the open list. It is scrolled to once the list
  // has collapsed, since collapsing moves the article up by its height.
  const pendingHeading = useRef<ArticleHeading | null>(null);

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

  return (
    <>
      <ImageLightbox contentRef={contentRef} html={html} />
      <ReaderPrintStyles />
      {html && (
        <Box data-reader-no-print sx={{ mb: 3 }}>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
            }}
          >
            {hasToc ? (
              <Button
                size="small"
                color="inherit"
                onClick={() => {
                  pendingHeading.current = null;
                  setContentsOpen((open) => !open);
                }}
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
                  whiteSpace: 'nowrap',
                  [TOC_RAIL_MEDIA]: { visibility: 'hidden' },
                }}
              >
                Contents
                <Box
                  component="span"
                  sx={{ display: { xs: 'none', sm: 'inline' }, ml: 0.5 }}
                >
                  · {headings.length} sections
                </Box>
              </Button>
            ) : (
              <span />
            )}
            <TextSizeControl />
          </Box>
          {hasToc && (
            <Collapse
              in={contentsOpen}
              unmountOnExit
              onExited={() => {
                const heading = pendingHeading.current;
                pendingHeading.current = null;
                if (heading) scrollToHeading(heading);
              }}
              sx={{ [TOC_RAIL_MEDIA]: { display: 'none' } }}
            >
              <Paper variant="outlined" sx={{ mt: 1, py: 1, borderRadius: 2 }}>
                <TocList
                  headings={headings}
                  activeIndex={activeIndex}
                  onSelect={(heading) => {
                    pendingHeading.current = heading;
                    setContentsOpen(false);
                  }}
                />
              </Paper>
            </Collapse>
          )}
        </Box>
      )}
      {html && hasToc && (
        <TocRail
          headings={headings}
          activeIndex={activeIndex}
          visible={inContent}
        />
      )}
    </>
  );
};
