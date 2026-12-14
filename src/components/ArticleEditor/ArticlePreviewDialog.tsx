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

      <Box
        sx={{
          minHeight: { xs: 220, sm: 280 },
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: coverUrl
            ? `linear-gradient(rgba(0,0,0,0.65), rgba(0,0,0,0.65)), url(${coverUrl})`
            : 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
          pt: { xs: 6, sm: 8 },
          pb: { xs: 6, sm: 8 },
        }}
      >
        <Box sx={{ width: '100%', maxWidth: 800, px: 3 }}>
          {title && (
            <Typography
              variant="h3"
              sx={{
                color: 'white',
                fontWeight: 800,
                lineHeight: 1.2,
                textShadow: '0 2px 8px rgba(0,0,0,0.25)',
                mb: subtitle ? 2 : 0,
                fontSize: { xs: '2rem', sm: '3rem' },
                overflowWrap: 'break-word',
              }}
            >
              {title}
            </Typography>
          )}
          {subtitle && (
            <Typography
              variant="h6"
              sx={{
                color: 'rgba(255,255,255,0.92)',
                lineHeight: 1.6,
                textShadow: '0 2px 8px rgba(0,0,0,0.18)',
              }}
            >
              {subtitle}
            </Typography>
          )}
        </Box>
      </Box>

      <Container
        maxWidth="lg"
        sx={{ mt: { xs: -4, sm: -6 }, position: 'relative', zIndex: 2 }}
      >
        <Box
          sx={(theme) => ({
            backgroundColor: theme.palette.background.paper,
            borderRadius: '24px 24px 0 0',
            minHeight: '50vh',
            pt: 4,
            pb: 8,
            boxShadow:
              theme.palette.mode === 'light'
                ? '0 -4px 24px rgba(0, 0, 0, 0.08)'
                : '0 -4px 24px rgba(0, 0, 0, 0.4)',
          })}
        >
          <Container maxWidth="md" sx={{ py: { xs: 2, sm: 4 } }}>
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
        </Box>
      </Container>
    </Dialog>
  );
}
