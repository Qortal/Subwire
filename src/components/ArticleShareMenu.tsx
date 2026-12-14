import { useState, type MouseEvent } from 'react';
import {
  Box,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
} from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import { ContentCopy, Link as LinkIcon, Share } from '@mui/icons-material';
import { showError, showSuccess } from 'qapp-core';
import torqLogo from '../assets/torq.webp';
import { copyToClipboard } from '../utils/clipboard';
import { buildArticleLink } from '../utils/torqShare';
import {
  ShareToTorqDialog,
  type ShareToTorqArticle,
} from './ShareToTorqDialog';

interface Props {
  article: ShareToTorqArticle | null;
  buttonSx?: SxProps<Theme>;
  size?: 'medium' | 'large';
}

/** Markdown link text: square brackets and backslashes escaped. */
function markdownLinkText(text: string): string {
  return text.replace(/[\\[\]]/g, '\\$&');
}

export function ArticleShareMenu({ article, buttonSx, size }: Props) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [torqOpen, setTorqOpen] = useState(false);

  const closeMenu = () => setAnchorEl(null);

  const copy = async (text: string, success: string) => {
    closeMenu();
    try {
      await copyToClipboard(text);
      showSuccess(success);
    } catch (error) {
      console.error('Error copying to clipboard:', error);
      showError('Failed to copy link. Please try again.');
    }
  };

  const handleCopyLink = () => {
    if (!article) return;
    copy(
      buildArticleLink(article.authorName, article.identifier),
      'Link copied to clipboard!'
    );
  };

  const handleCopyMarkdown = () => {
    if (!article) return;
    const link = buildArticleLink(article.authorName, article.identifier);
    const title =
      (!article.hideTitle && article.title.trim()) ||
      (article.type === 'episode' ? 'SubWire episode' : 'SubWire essay');
    copy(`[${markdownLinkText(title)}](${link})`, 'Markdown link copied!');
  };

  const handleShareOnTorq = () => {
    closeMenu();
    if (article) setTorqOpen(true);
  };

  return (
    <>
      <Tooltip title="Share">
        <IconButton
          aria-label="Share"
          aria-haspopup="menu"
          size={size}
          onClick={(e: MouseEvent<HTMLElement>) => setAnchorEl(e.currentTarget)}
          sx={buttonSx}
        >
          <Share />
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={closeMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem onClick={handleCopyLink} disabled={!article}>
          <ListItemIcon>
            <ContentCopy fontSize="small" />
          </ListItemIcon>
          <ListItemText>Copy link</ListItemText>
        </MenuItem>
        <MenuItem onClick={handleCopyMarkdown} disabled={!article}>
          <ListItemIcon>
            <LinkIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>Copy as Markdown link</ListItemText>
        </MenuItem>
        <MenuItem onClick={handleShareOnTorq} disabled={!article}>
          <ListItemIcon>
            <Box
              component="img"
              src={torqLogo}
              alt=""
              sx={{ width: 20, height: 20, borderRadius: 0.5 }}
            />
          </ListItemIcon>
          <ListItemText>Share on Torq</ListItemText>
        </MenuItem>
      </Menu>
      <ShareToTorqDialog
        open={torqOpen}
        article={article}
        onClose={() => setTorqOpen(false)}
      />
    </>
  );
}
