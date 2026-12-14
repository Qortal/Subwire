import { useState } from 'react';
import { Box, Chip, Dialog, Typography } from '@mui/material';
import {
  InsertDriveFileOutlined as FileIcon,
  PlayCircleOutline as VideoIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { showError, showSuccess } from 'qapp-core';
import { commentPieces } from '../../utils/commentText';
import { copyToClipboard } from '../../utils/clipboard';
import type { Tqc1Media } from '../../utils/tqc1';

declare const qortalRequest: (params: {
  action: string;
  qortalLink?: string;
}) => Promise<unknown>;

const inlineButton = {
  background: 'none',
  border: 0,
  p: 0,
  font: 'inherit',
  display: 'inline',
  cursor: 'pointer',
  textAlign: 'left',
  '&:hover': { textDecoration: 'underline' },
  '&:focus-visible': {
    borderRadius: '3px',
    outline: '2px solid',
    outlineColor: 'primary.main',
  },
} as const;

interface CommentTextProps {
  text: string;
  /** Stored on the chain: shown a little larger. */
  big?: boolean;
  /** The comment's author: media without a name of their own are theirs. */
  author: string;
  media?: Tqc1Media[];
}

/** A comment's plain text: mentions open profiles, links open or copy. */
export function CommentText({ text, big, author, media }: CommentTextProps) {
  const navigate = useNavigate();
  const [fullImage, setFullImage] = useState<string | null>(null);

  const openLink = (link: string) => {
    if (link.startsWith('qortal://')) {
      qortalRequest({ action: 'OPEN_NEW_TAB', qortalLink: link }).catch(
        (error) => {
          console.error(error);
          showError('That link could not be opened.');
        }
      );
      return;
    }
    copyToClipboard(link)
      .then(() => showSuccess('Link copied to clipboard!'))
      .catch(console.error);
  };

  const images = (media || []).filter((m) => m.service === 'IMAGE');
  const others = (media || []).filter((m) => m.service !== 'IMAGE');

  return (
    <>
      <Typography
        component="div"
        sx={{
          fontSize: big ? '1.15rem' : '1rem',
          lineHeight: 1.5,
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          color: 'text.primary',
        }}
      >
        {commentPieces(text).map((piece, index) => {
          if ('mention' in piece) {
            return (
              <Box
                key={index}
                component="button"
                type="button"
                onClick={() =>
                  navigate(`/author/${encodeURIComponent(piece.mention)}`)
                }
                sx={{ ...inlineButton, color: 'primary.main', fontWeight: 600 }}
              >
                {`@${piece.mention}`}
              </Box>
            );
          }
          if ('link' in piece) {
            return (
              <Box
                key={index}
                component="button"
                type="button"
                title={
                  piece.link.startsWith('qortal://')
                    ? 'Open in a new tab'
                    : 'Copy link'
                }
                onClick={() => openLink(piece.link)}
                sx={{
                  ...inlineButton,
                  color: (theme) =>
                    theme.palette.mode === 'light' ? '#0f7ae5' : '#5eaeff',
                  overflowWrap: 'anywhere',
                }}
              >
                {piece.link}
              </Box>
            );
          }
          return <span key={index}>{piece.text}</span>;
        })}
      </Typography>
      {images.length > 0 && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
          {images.map((image) => {
            const src = `/arbitrary/IMAGE/${encodeURIComponent(image.name || author)}/${encodeURIComponent(image.identifier)}?async=true`;
            return (
              <Box
                key={image.identifier}
                component="img"
                src={src}
                alt=""
                loading="lazy"
                onClick={() => setFullImage(src)}
                sx={{
                  maxHeight: 240,
                  maxWidth: '100%',
                  borderRadius: 1,
                  cursor: 'zoom-in',
                  display: 'block',
                }}
              />
            );
          })}
        </Box>
      )}
      {others.length > 0 && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
          {others.map((item) => (
            <Chip
              key={item.identifier}
              size="small"
              variant="outlined"
              icon={
                item.service === 'VIDEO' ? (
                  <VideoIcon fontSize="small" />
                ) : (
                  <FileIcon fontSize="small" />
                )
              }
              label={item.service === 'VIDEO' ? 'video' : 'file'}
            />
          ))}
        </Box>
      )}
      <Dialog
        open={!!fullImage}
        onClose={() => setFullImage(null)}
        maxWidth="lg"
      >
        {fullImage && (
          <Box
            component="img"
            src={fullImage}
            alt=""
            onClick={() => setFullImage(null)}
            sx={{ display: 'block', maxWidth: '100%', maxHeight: '90vh' }}
          />
        )}
      </Dialog>
    </>
  );
}
