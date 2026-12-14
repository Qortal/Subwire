import { useMemo, type ReactNode } from 'react';
import {
  Box,
  Button,
  Container,
  Dialog,
  Toolbar,
  Typography,
} from '@mui/material';
import { Close as CloseIcon } from '@mui/icons-material';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { articleBodyStyles } from '../../styles/articleBody';
import {
  ArticleSubtitle,
  ArticleTitle,
  ContentContainer,
  ContentSection,
  HeroAvatar,
  HeroContent,
  HeroSection,
  heroCoverStyle,
  heroCoverSx,
} from '../../styles/articleHero';

// A transparent 1×1 GIF, shown instead of remote images (no web2 loads).
const BLANK_IMAGE =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const IMAGE_REF = /(!\[[^\]]*\]\()([^)\s]+)/g;
const SAFE_URI =
  /^(?:https?:|qortal:|mailto:|blob:|data:image\/|#|\/|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i;

interface ArticlePreviewDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  coverUrl?: string;
  markdown: string;
  resolveImage: (ref: string) => string | null;
  /** Shown above the body, e.g. the episode's player. */
  media?: ReactNode;
  authorName?: string | null;
}

/** Full-screen preview of the article as readers will see it. */
export function ArticlePreviewDialog({
  open,
  onClose,
  title,
  subtitle,
  coverUrl,
  markdown,
  resolveImage,
  media,
  authorName,
}: ArticlePreviewDialogProps) {
  const html = useMemo(() => {
    if (!open || !markdown) return '';
    const withImages = markdown.replace(
      IMAGE_REF,
      (whole: string, start: string, ref: string) => {
        const url = resolveImage(ref);
        if (url) return start + url;
        if (/^https?:/i.test(ref)) return start + BLANK_IMAGE;
        return whole;
      }
    );
    const rendered = marked.parse(withImages, {
      breaks: true,
      gfm: true,
      async: false,
    }) as string;
    return DOMPurify.sanitize(rendered, { ALLOWED_URI_REGEXP: SAFE_URI });
  }, [open, markdown, resolveImage]);

  const empty = !title && !subtitle && !markdown;

  return (
    <Dialog fullScreen open={open} onClose={onClose}>
      <Toolbar
        sx={{
          position: 'sticky',
          top: 0,
          zIndex: 3,
          bgcolor: 'background.paper',
          borderBottom: 1,
          borderColor: 'divider',
          justifyContent: 'space-between',
        }}
      >
        <Typography variant="h6" fontWeight={600}>
          Preview
        </Typography>
        <Button
          onClick={onClose}
          startIcon={<CloseIcon />}
          sx={{ textTransform: 'none', borderRadius: 10 }}
        >
          Back to editing
        </Button>
      </Toolbar>

      <HeroSection sx={heroCoverSx} style={heroCoverStyle(coverUrl)}>
        <HeroContent>
          {title && <ArticleTitle variant="h1">{title}</ArticleTitle>}
          {subtitle && <ArticleSubtitle>{subtitle}</ArticleSubtitle>}
          {authorName && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <HeroAvatar
                src={`/arbitrary/THUMBNAIL/${authorName}/qortal_avatar?apiVersion=2`}
                alt=""
              >
                {authorName[0]?.toUpperCase()}
              </HeroAvatar>
              <Typography variant="body1" fontWeight={600} color="white">
                {authorName}
              </Typography>
            </Box>
          )}
        </HeroContent>
      </HeroSection>

      <ContentSection>
        <ContentContainer maxWidth="lg">
          <Container maxWidth="md" sx={{ py: 4 }}>
            {media}
            {html && (
              <Box
                sx={(theme) => articleBodyStyles(theme)}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            )}
            {empty && (
              <Box sx={{ textAlign: 'center', py: 8, color: 'text.secondary' }}>
                <Typography variant="h6">Nothing to preview yet</Typography>
                <Typography variant="body2">
                  Start writing to see a preview of your post
                </Typography>
              </Box>
            )}
          </Container>
        </ContentContainer>
      </ContentSection>
    </Dialog>
  );
}
