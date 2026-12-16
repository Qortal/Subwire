import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import {
  Box,
  Button,
  ButtonBase,
  Container,
  IconButton,
  InputBase,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { styled } from '@mui/material/styles';
import {
  AddPhotoAlternateOutlined as AddCoverIcon,
  DeleteOutline as RemoveIcon,
  ImageOutlined as ChangeCoverIcon,
} from '@mui/icons-material';
import { useDropzone } from 'react-dropzone';
import {
  articleSubtitleStyles,
  articleTitleStyles,
  ContentContainer,
  ContentSection,
  HeroAvatar,
  HeroContent,
  HeroSection,
  heroCoverStyle,
  heroCoverSx,
} from '../../styles/articleHero';
import {
  byteLimitHint,
  byteLimitProps,
  SUBTITLE_MAX_BYTES,
  TITLE_MAX_BYTES,
} from './byteLimit';

// The title and subtitle typed in place on the cover, in the reading page's
// typography.
const HeroTitleInput = styled(InputBase)(({ theme }) => ({
  ...theme.typography.h1,
  ...articleTitleStyles(theme),
  display: 'flex',
  width: '100%',
  padding: 0,
  borderRadius: 4,
  transition: 'background-color 0.2s ease, box-shadow 0.2s ease',
  '& .MuiInputBase-input': {
    padding: 0,
    textShadow: 'inherit',
    '&::placeholder': { color: 'inherit', opacity: 0.6 },
  },
  '&:hover, &.Mui-focused': {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    boxShadow: '0 0 0 8px rgba(255, 255, 255, 0.08)',
  },
}));

const HeroSubtitleInput = styled(InputBase)(({ theme }) => ({
  ...theme.typography.body1,
  ...articleSubtitleStyles(theme),
  display: 'flex',
  width: '100%',
  padding: 0,
  borderRadius: 4,
  transition: 'background-color 0.2s ease, box-shadow 0.2s ease',
  '& .MuiInputBase-input': {
    padding: 0,
    '&::placeholder': { color: 'inherit', opacity: 0.6 },
  },
  '&:hover, &.Mui-focused': {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    boxShadow: '0 0 0 8px rgba(255, 255, 255, 0.08)',
  },
}));

// Without a cover: plain fields on the page, their text in line with the
// body's.
const flushFieldSx = {
  '& .MuiInputBase-root': { paddingLeft: 0, paddingRight: 0 },
  '& .MuiFormHelperText-root': { marginLeft: 0, marginRight: 0 },
};

const TitleField = styled(TextField)(({ theme }) => ({
  ...flushFieldSx,
  '& .MuiInputBase-root': {
    ...flushFieldSx['& .MuiInputBase-root'],
    fontSize: '2.5rem',
    fontWeight: 700,
    lineHeight: 1.3,
  },
  '& .MuiOutlinedInput-notchedOutline': {
    border: 'none',
  },
  [theme.breakpoints.down('md')]: {
    '& .MuiInputBase-root': { fontSize: '2rem' },
  },
  [theme.breakpoints.down('sm')]: {
    '& .MuiInputBase-root': { fontSize: '1.75rem' },
  },
}));

const SubtitleField = styled(TextField)(({ theme }) => ({
  ...flushFieldSx,
  '& .MuiInputBase-root': {
    ...flushFieldSx['& .MuiInputBase-root'],
    fontSize: '1.25rem',
    color: theme.palette.text.secondary,
  },
  '& .MuiOutlinedInput-notchedOutline': {
    border: 'none',
  },
  [theme.breakpoints.down('sm')]: {
    '& .MuiInputBase-root': { fontSize: '1.1rem' },
  },
}));

const glassSx = {
  color: 'white',
  bgcolor: 'rgba(0, 0, 0, 0.25)',
  backdropFilter: 'blur(10px)',
  border: '1px solid rgba(255, 255, 255, 0.3)',
  '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.2)' },
  '&:focus-visible': { outline: '2px solid white', outlineOffset: 2 },
} as const;

const singleLine = (value: string) => value.replace(/[\r\n]+/g, ' ');

interface ArticleFrameProps {
  title: string;
  subtitle: string;
  onTitleChange: (title: string) => void;
  onSubtitleChange: (subtitle: string) => void;
  /** Enter in the subtitle moves on to the body. */
  onSubtitleEnter?: () => void;
  coverUrl: string;
  onCoverFile: (file: File) => void;
  onRemoveCover: () => void;
  authorName?: string | null;
  /** Shown under the author's name, where readers see the date. */
  authorNote?: string;
  /** The body, below the header, on the same sheet as the reading page. */
  children: ReactNode;
}

/**
 * The Write and Edit pages' header and sheet. With a cover, the title and
 * subtitle are typed on top of it, as the published article shows them.
 */
export function ArticleFrame({
  title,
  subtitle,
  onTitleChange,
  onSubtitleChange,
  onSubtitleEnter,
  coverUrl,
  onCoverFile,
  onRemoveCover,
  authorName,
  authorNote,
  children,
}: ArticleFrameProps) {
  const subtitleRef = useRef<HTMLTextAreaElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  // Remove cover takes its button away with the hero: focus then moves to
  // the Add a cover image button that takes its place
  const focusAddCoverRef = useRef(false);
  const removeCover = () => {
    focusAddCoverRef.current = true;
    onRemoveCover();
  };
  useEffect(() => {
    if (coverUrl || !focusAddCoverRef.current) return;
    focusAddCoverRef.current = false;
    sheetRef.current
      ?.querySelector<HTMLElement>('[data-add-cover]')
      ?.focus({ preventScroll: true });
  }, [coverUrl]);
  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop: (files: File[]) => {
      const file = files[0];
      if (file?.type.startsWith('image/')) onCoverFile(file);
    },
    accept: { 'image/*': ['.png', '.jpg', '.jpeg', '.gif', '.webp'] },
    multiple: false,
    noClick: true,
    noKeyboard: true,
  });

  const onTitleKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      subtitleRef.current?.focus();
    }
  };
  const onSubtitleKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      onSubtitleEnter?.();
    }
  };

  const titleHint = byteLimitHint(title, TITLE_MAX_BYTES, 'title');
  const subtitleHint = byteLimitHint(subtitle, SUBTITLE_MAX_BYTES, 'subtitle');
  const hint = (h: typeof titleHint, id: string) =>
    h && (
      <Typography
        id={id}
        variant="caption"
        component="p"
        sx={{
          mt: -2,
          mb: 2,
          color: h.over ? 'warning.light' : 'rgba(255, 255, 255, 0.75)',
        }}
      >
        {h.text}
      </Typography>
    );

  const coverInput = <input {...getInputProps()} aria-label="Cover image" />;

  // The body (children) keeps one place in the tree with or without a cover,
  // so adding or removing the cover never remounts the editor.
  return (
    <>
      {coverUrl && (
        <HeroSection
          {...getRootProps()}
          aria-label="Article header"
          role="group"
          sx={heroCoverSx}
          style={heroCoverStyle(coverUrl)}
        >
          {coverInput}
          <Box
            sx={{
              position: 'absolute',
              top: { xs: 12, sm: 16 },
              right: { xs: 12, sm: 16 },
              zIndex: 2,
              display: 'flex',
              gap: 1,
            }}
          >
            <Button
              size="small"
              startIcon={<ChangeCoverIcon />}
              onClick={open}
              sx={{
                ...glassSx,
                textTransform: 'none',
                borderRadius: 10,
                px: 1.5,
              }}
            >
              Change cover
            </Button>
            <Tooltip title="Remove cover">
              <IconButton
                size="small"
                aria-label="Remove cover"
                onClick={removeCover}
                sx={glassSx}
              >
                <RemoveIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>

          <HeroContent>
            <HeroTitleInput
              multiline
              placeholder="Title"
              value={title}
              onChange={(e) => onTitleChange(singleLine(e.target.value))}
              onKeyDown={onTitleKey}
              inputProps={{
                'aria-label': 'Title',
                'aria-describedby': titleHint ? 'title-bytes' : undefined,
              }}
            />
            {hint(titleHint, 'title-bytes')}
            <HeroSubtitleInput
              multiline
              placeholder="Subtitle (optional)"
              value={subtitle}
              onChange={(e) => onSubtitleChange(singleLine(e.target.value))}
              onKeyDown={onSubtitleKey}
              inputRef={subtitleRef}
              inputProps={{
                'aria-label': 'Subtitle',
                'aria-describedby': subtitleHint ? 'subtitle-bytes' : undefined,
              }}
            />
            {hint(subtitleHint, 'subtitle-bytes')}
            {authorName && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <HeroAvatar
                  src={`/arbitrary/THUMBNAIL/${authorName}/qortal_avatar?apiVersion=2`}
                  alt=""
                >
                  {authorName[0]?.toUpperCase()}
                </HeroAvatar>
                <Box>
                  <Typography variant="body1" fontWeight={600} color="white">
                    {authorName}
                  </Typography>
                  {authorNote && (
                    <Typography
                      variant="body2"
                      sx={{ color: 'rgba(255, 255, 255, 0.8)' }}
                    >
                      {authorNote}
                    </Typography>
                  )}
                </Box>
              </Box>
            )}
          </HeroContent>

          {isDragActive && (
            <Box
              sx={{
                position: 'absolute',
                inset: 12,
                zIndex: 3,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '2px dashed rgba(255, 255, 255, 0.8)',
                borderRadius: '16px',
                bgcolor: 'rgba(0, 0, 0, 0.45)',
                color: 'white',
                pointerEvents: 'none',
              }}
            >
              <Typography variant="h6" fontWeight={600}>
                Drop to replace the cover
              </Typography>
            </Box>
          )}
        </HeroSection>
      )}

      <ContentSection sx={coverUrl ? undefined : { mt: { xs: 2, sm: 3 } }}>
        <ContentContainer maxWidth="lg">
          <Container ref={sheetRef} maxWidth="md" sx={{ py: { xs: 1, sm: 2 } }}>
            {!coverUrl && (
              <>
                {coverInput}
                <ButtonBase
                  {...getRootProps({ onClick: open, role: 'button' })}
                  data-add-cover
                  focusRipple
                  sx={{
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 0.5,
                    py: { xs: 3, sm: 4 },
                    px: 2,
                    mb: 3,
                    borderRadius: '16px',
                    border: 2,
                    borderStyle: 'dashed',
                    borderColor: isDragActive ? 'primary.main' : 'divider',
                    bgcolor: isDragActive ? 'action.hover' : 'transparent',
                    color: 'text.secondary',
                    transition:
                      'border-color 0.2s ease, background-color 0.2s ease',
                    '&:hover, &.Mui-focusVisible': {
                      borderColor: 'primary.main',
                      bgcolor: 'action.hover',
                    },
                  }}
                >
                  <AddCoverIcon sx={{ fontSize: 40, color: 'primary.main' }} />
                  <Typography
                    component="span"
                    variant="subtitle1"
                    fontWeight={600}
                    color="text.primary"
                    sx={{ display: 'block' }}
                  >
                    {isDragActive ? 'Drop the image here' : 'Add a cover image'}
                  </Typography>
                  <Typography
                    component="span"
                    variant="body2"
                    sx={{ display: 'block' }}
                  >
                    Required. Your title is shown on top of it. 16:9 works best.
                  </Typography>
                </ButtonBase>

                <TitleField
                  fullWidth
                  multiline
                  placeholder="Title"
                  value={title}
                  onChange={(e) => onTitleChange(singleLine(e.target.value))}
                  onKeyDown={onTitleKey}
                  variant="outlined"
                  sx={{ mb: 1 }}
                  {...byteLimitProps(title, TITLE_MAX_BYTES, 'title')}
                />
                <SubtitleField
                  fullWidth
                  multiline
                  placeholder="Subtitle (optional)"
                  value={subtitle}
                  onChange={(e) => onSubtitleChange(singleLine(e.target.value))}
                  onKeyDown={onSubtitleKey}
                  inputRef={subtitleRef}
                  variant="outlined"
                  sx={{ mb: 2 }}
                  {...byteLimitProps(subtitle, SUBTITLE_MAX_BYTES, 'subtitle')}
                />
              </>
            )}
            {children}
          </Container>
        </ContentContainer>
      </ContentSection>
    </>
  );
}
