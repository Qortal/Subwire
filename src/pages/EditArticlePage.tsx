import {
  useState,
  useRef,
  useEffect,
  useMemo,
  useCallback,
  lazy,
  Suspense,
} from 'react';
import { styled } from '@mui/material/styles';
import {
  Container,
  Typography,
  Box,
  TextField,
  Button,
  IconButton,
  Paper,
  Chip,
  CircularProgress,
  Alert,
} from '@mui/material';
import {
  Publish,
  Visibility as PreviewIcon,
  Close as CloseIcon,
  CloudUpload as UploadIcon,
  ArrowBack,
  Videocam as VideocamIcon,
  AudioFile as AudioFileIcon,
} from '@mui/icons-material';
import { useDropzone } from 'react-dropzone';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  useGlobal,
  showError,
  showSuccess,
  showLoading,
  dismissToast,
  usePublish,
  VideoPlayer,
  Service,
} from 'qapp-core';
import {
  publishArticle,
  compressImage,
  MediaAttachment,
  ArticleMedia,
  VideoMetadata,
} from '../utils/articleQdn';
import { VideoMetadataDialog } from '../components/VideoMetadataDialog';
import { AudioPlayerDisplay } from '../components/AudioPlayerDisplay';
import { useAudioMetadata } from '../hooks/useAudioMetadata';
import { useVideoMetadata } from '../hooks/useVideoMetadata';
import { useDecryptArticle } from '../hooks/useDecryptArticle';
import { SERVICE_DOCUMENT } from '../constants/qdn';
import {
  deleteDraft,
  generateDraftId,
  getDraft,
  migrateLegacyDraft,
  saveDraft,
  type ArticleDraft,
} from '../utils/draftStorage';
import { fileToBase64, base64ToFile } from '../utils/mapHelpers';
import { ensureImageDataUrl } from '../utils/imageDataUrl';
import type { ArticleEditorHandle } from '../components/ArticleEditor/ArticleEditor';
import { EditorSkeleton } from '../components/ArticleEditor/EditorSkeleton';
import { ArticlePreviewDialog } from '../components/ArticleEditor/ArticlePreviewDialog';
import { createImageStore } from '../components/ArticleEditor/imageStore';
import {
  byteLimitProps,
  SUBTITLE_MAX_BYTES,
  TITLE_MAX_BYTES,
} from '../components/ArticleEditor/byteLimit';
import {
  draftChangeKey,
  useDraftAutosave,
} from '../components/ArticleEditor/useDraftAutosave';
import { UnsavedChangesDialog } from '../components/ArticleEditor/UnsavedChangesDialog';
import { EditDraftOffer } from '../components/ArticleEditor/EditDraftOffer';
import { DraftStatusButton } from '../components/ArticleEditor/DraftStatusButton';

const ArticleEditor = lazy(
  () => import('../components/ArticleEditor/ArticleEditor')
);

const EditorContainer = styled(Box)(({ theme }) => ({
  minHeight: '100vh',
  backgroundColor: theme.palette.background.default,
}));

const EditorHeader = styled(Box)(({ theme }) => ({
  position: 'sticky',
  top: 0,
  zIndex: 100,
  backgroundColor: theme.palette.background.paper,
  borderBottom: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(2, 3),
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
}));

const TitleField = styled(TextField)(({ theme }) => ({
  '& .MuiInputBase-root': {
    fontSize: '2.5rem',
    fontWeight: 700,
    border: 'none',
  },
  '& .MuiOutlinedInput-notchedOutline': {
    border: 'none',
  },
  [theme.breakpoints.down('md')]: {
    '& .MuiInputBase-root': {
      fontSize: '2rem',
    },
  },
}));

const SubtitleField = styled(TextField)(({ theme }) => ({
  '& .MuiInputBase-root': {
    fontSize: '1.25rem',
    color: theme.palette.text.secondary,
  },
  '& .MuiOutlinedInput-notchedOutline': {
    border: 'none',
  },
}));

const PublishButton = styled(Button)(() => ({
  borderRadius: 10,
  textTransform: 'none',
  fontWeight: 600,
  padding: '8px 24px',
}));

const CoverImageContainer = styled(Paper)(({ theme }) => ({
  border: `2px dashed ${theme.palette.divider}`,
  borderRadius: 16,
  padding: theme.spacing(4),
  textAlign: 'center',
  cursor: 'pointer',
  transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
  backgroundColor: theme.palette.background.default,
  marginBottom: theme.spacing(3),
  '&:hover': {
    borderColor: theme.palette.primary.main,
    backgroundColor: theme.palette.action.hover,
    transform: 'translateY(-2px)',
  },
}));

const CoverImagePreview = styled(Box)(({ theme }) => ({
  position: 'relative',
  borderRadius: 12,
  overflow: 'hidden',
  marginBottom: theme.spacing(3),
  border: `1px solid ${theme.palette.divider}`,
  '& img': {
    width: '100%',
    height: 'auto',
    maxHeight: 400,
    objectFit: 'cover',
    display: 'block',
  },
}));

const RemoveCoverButton = styled(IconButton)(({ theme }) => ({
  position: 'absolute',
  top: theme.spacing(1),
  right: theme.spacing(1),
  backgroundColor: theme.palette.background.paper,
  '&:hover': {
    backgroundColor: theme.palette.error.main,
    color: 'white',
  },
}));

const VideoPreviewStyled = styled('video')(({ theme }) => ({
  width: '100%',
  maxHeight: '500px',
  borderRadius: theme.spacing(2),
  marginBottom: theme.spacing(3),
  backgroundColor: theme.palette.background.default,
  border: `1px solid ${theme.palette.divider}`,
}));

const VideoPlayerContainer = styled(Box)(({ theme }) => ({
  width: '100%',
  height: '500px',
  marginBottom: theme.spacing(3),
  borderRadius: theme.spacing(2),
  overflow: 'hidden',
  border: `1px solid ${theme.palette.divider}`,
}));

const LoadingContainer = styled(Box)({
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  padding: '4rem',
  minHeight: '400px',
});

interface ArticleData {
  title: string;
  subtitle?: string;
  content: string;
  tags?: string[];
  category?: number;
  coverImage?: {
    src: string;
  };
  images?: Array<{
    name: string;
    src: string;
  }>;
  media?: ArticleMedia[];
  type?: 'essay' | 'episode';
  groupId?: number; // For encrypted articles
  encryptedContent?: string; // Encrypted article payload (private group)
  timestamp?: number;
}

export const EditArticlePage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { name, identifier } = useParams<{
    name: string;
    identifier: string;
  }>();
  const { auth, identifierOperations, lists } = useGlobal();
  const { publishMultipleResources } = usePublish();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [content, setContent] = useState('');
  // The latest body, also once the editor has gone (saving on leaving).
  const contentRef = useRef('');
  const [coverImage, setCoverImage] = useState<File | null>(null);
  const [coverImagePreview, setCoverImagePreview] = useState<string>('');
  const [existingCoverImage, setExistingCoverImage] = useState<string>('');
  // A new cover is compressed once, when chosen.
  const [coverImageCompressed, setCoverImageCompressed] = useState(false);
  // The body as loaded; the editor mounts once it is known.
  const [initialMarkdown, setInitialMarkdown] = useState<string | null>(null);
  const editorRef = useRef<ArticleEditorHandle>(null);
  const imageStore = useMemo(() => createImageStore(), []);
  const coverImageInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [articleType, setArticleType] = useState<'essay' | 'episode'>('essay');

  // Video/audio state for episodes (same shape as WritePage)
  const [existingMedia, setExistingMedia] = useState<ArticleMedia[]>([]);
  const [mediaFile, setMediaFile] = useState<{
    file: File;
    name: string;
    type: 'audio' | 'video';
  } | null>(null);
  const [videoMetadata, setVideoMetadata] = useState<VideoMetadata | null>(
    null
  );
  const [showMetadataDialog, setShowMetadataDialog] = useState(false);

  // Edit draft (edit_<identifier>): saved while editing, deleted on update
  const [draftId, setDraftId] = useState<string>('');
  const [editorKey, setEditorKey] = useState('');
  const draftCreatedAtRef = useRef<number | null>(null);
  // A saved edit draft newer than the article, offered for restoring
  const [draftOffer, setDraftOffer] = useState<ArticleDraft | null>(null);
  const [draftChecked, setDraftChecked] = useState(false);

  // Fetch the article using usePublish
  const { resource, isLoading, hasResource } = usePublish(2, 'JSON', {
    service: SERVICE_DOCUMENT,
    name: name || '',
    identifier: identifier || '',
  });

  const articleData = resource?.data as ArticleData | undefined;

  // Decrypt encrypted article content (for private group articles)
  const { decryptedContent } = useDecryptArticle(articleData || null);
  const isEncryptedArticle =
    !!articleData?.groupId && !!articleData?.encryptedContent;
  const hasInitializedRef = useRef(false);

  useEffect(() => {
    hasInitializedRef.current = false;
    setInitialMarkdown(null);
    setDraftOffer(null);
    setDraftChecked(false);
  }, [identifier, name]);

  useEffect(() => () => imageStore.revokeAll(), [imageStore]);

  // Published images, which the body refers to as subwire-image://N
  const existingImages = useMemo(
    () =>
      (articleData?.images || decryptedContent?.images || []) as Array<{
        name: string;
        src: string;
      }>,
    [articleData?.images, decryptedContent?.images]
  );
  const resolveImage = useCallback(
    (ref: string) => {
      const match = /^subwire-image:\/\/(\d+)$/.exec(ref);
      if (match) {
        return (
          ensureImageDataUrl(existingImages[Number(match[1])]?.src) ?? null
        );
      }
      return imageStore.resolve(ref);
    },
    [existingImages, imageStore]
  );

  // Filter video and audio files from existing videos
  const videoFiles = useMemo(() => {
    return existingMedia?.filter(
      (v) => v.mimeType && v.mimeType.startsWith('video/')
    );
  }, [existingMedia]);

  const audioFiles = useMemo(() => {
    return existingMedia?.filter(
      (v) => v.mimeType && v.mimeType.startsWith('audio/')
    );
  }, [existingMedia]);

  // Fetch metadata for preview
  const { videosWithMetadata } = useVideoMetadata(
    videoFiles,
    articleData?.groupId
  );
  const { audiosWithMetadata } = useAudioMetadata(
    audioFiles,
    articleData?.groupId
  );

  // Check if user is the author
  const isAuthor = auth?.name === name;

  // Compress a new cover once, when chosen (publish then uses it as is).
  const setCover = async (file: File) => {
    const blob = await compressImage(file, 0.8, 1920);
    const compressed = blob !== file;
    const cover = compressed
      ? new File([blob], file.name, { type: blob.type || 'image/webp' })
      : file;
    setCoverImage(cover);
    setCoverImagePreview(URL.createObjectURL(cover));
    setCoverImageCompressed(compressed);
  };

  // Handler functions that need to be defined before hooks that use them
  const handleCoverImageDrop = (files: File[]) => {
    const file = files[0];
    if (file && file.type.startsWith('image/')) {
      void setCover(file);
    }
  };

  // Dropzone for cover image - MUST be before any conditional returns
  const {
    getRootProps: getCoverImageRootProps,
    getInputProps: getCoverImageInputProps,
    isDragActive: isCoverImageDragActive,
  } = useDropzone({
    onDrop: handleCoverImageDrop,
    accept: {
      'image/*': ['.png', '.jpg', '.jpeg', '.gif', '.webp'],
    },
    multiple: false,
    noClick: false,
  });

  // Process media file (same pattern as WritePage) - used by drop and could be used by file input
  const processMediaFile = (file: File) => {
    const isVideo = file.type.startsWith('video/');
    const isAudio = file.type.startsWith('audio/');

    if (isVideo || isAudio) {
      setMediaFile({
        file,
        name: file.name,
        type: isVideo ? 'video' : 'audio',
      });

      // Open metadata dialog for video files only
      if (isVideo) {
        setShowMetadataDialog(true);
      }
    }
  };

  const handleMediaDrop = (acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (file) {
      processMediaFile(file);
    }
  };

  const {
    getRootProps: getMediaRootProps,
    getInputProps: getMediaInputProps,
    isDragActive: isMediaDragActive,
  } = useDropzone({
    onDrop: handleMediaDrop,
    accept: {
      'video/*': ['.mp4', '.webm', '.ogg', '.mov', '.avi'],
      'audio/*': ['.mp3', '.wav', '.ogg', '.m4a'],
    },
    multiple: false,
    noClick: false,
  });

  // Writes the edit draft as it is now (autosave and on leaving)
  const writeDraft = async () => {
    if (!auth?.name || !draftId || !identifier) return;
    const markdown = editorRef.current?.getMarkdown() ?? contentRef.current;
    const contentImages = await imageStore.toDraftRecord(markdown);
    // Only a newly chosen cover is kept; the published one stays as it is.
    const coverImageData = coverImage
      ? await fileToBase64(coverImage)
      : undefined;
    draftCreatedAtRef.current ??= Date.now();
    await saveDraft(auth.name, {
      id: draftId,
      userName: auth.name,
      type: articleType,
      version: 2,
      title,
      subtitle,
      content: markdown,
      coverImageData,
      coverImageFilename: coverImage?.name,
      coverImageMimeType: coverImage?.type,
      contentImages,
      createdAt: draftCreatedAtRef.current,
      isEdit: true,
      originalIdentifier: identifier,
    });
  };

  const autosave = useDraftAutosave({
    // Not while a saved draft is offered, so it is not overwritten.
    enabled:
      isAuthor &&
      !!draftId &&
      initialMarkdown !== null &&
      draftChecked &&
      !draftOffer,
    changeKey: draftChangeKey(content, title, subtitle, coverImage),
    isEmpty: !title.trim() && !subtitle.trim() && !content.trim(),
    save: writeDraft,
    snapshot: () => {
      const body = editorRef.current?.getMarkdown() ?? contentRef.current;
      return {
        changeKey: draftChangeKey(body, title, subtitle, coverImage),
        isEmpty: !title.trim() && !subtitle.trim() && !body.trim(),
      };
    },
  });
  const { setBaseline, markEditorSettled } = autosave;
  const handleContentChange = useCallback(
    (markdown: string) => {
      contentRef.current = markdown;
      setContent(markdown);
      markEditorSettled();
    },
    [markEditorSettled]
  );

  // Saves at once: the status button and Ctrl+S / Cmd+S in the editor.
  const handleSaveDraft = async () => {
    if (!(await autosave.saveNow(true))) {
      showError('Your draft could not be saved. Please try again.');
    }
  };

  // Populate form with existing article data
  useEffect(() => {
    if (!articleData) return;
    if (hasInitializedRef.current) return;
    if (isEncryptedArticle && !decryptedContent) return;

    // Use decrypted values when present (encrypted articles), otherwise fall back to public fields
    const effectiveTitle =
      (articleData.title || '').trim() ||
      (decryptedContent?.title || '').trim() ||
      '';
    const effectiveSubtitle =
      (articleData.subtitle || '').trim() ||
      (decryptedContent?.subtitle || '').trim() ||
      '';
    const effectiveContent =
      decryptedContent?.content ?? articleData.content ?? '';

    setTitle(effectiveTitle);
    setSubtitle(effectiveSubtitle);
    setArticleType(articleData.type || 'essay');

    // Keep content with subwire-image:// references for editing
    setContent(effectiveContent);
    contentRef.current = effectiveContent;
    setInitialMarkdown(effectiveContent);
    setEditorKey(identifier || '');

    // Cover image: prefer public cover (partial encryption), otherwise use decrypted cover (full encryption)
    const coverSrc =
      articleData.coverImage?.src ?? decryptedContent?.coverImage?.src;
    if (coverSrc) {
      const coverUrl =
        typeof coverSrc === 'string' ? ensureImageDataUrl(coverSrc) || '' : '';
      setExistingCoverImage(coverUrl);
      setCoverImagePreview(coverUrl);
    }

    // Existing media: for encrypted articles, media may only exist inside decryptedContent
    const effectiveMedia =
      articleData.media && articleData.media.length > 0
        ? articleData.media
        : (decryptedContent?.media as any[] | undefined);
    if (effectiveMedia && effectiveMedia.length > 0) {
      setExistingMedia(effectiveMedia as any);
    }

    // Generate draft ID for cleanup after update
    if (auth?.name && identifier) {
      setDraftId(
        generateDraftId(articleData.type || 'essay', true, identifier)
      );
    }
    // The article as loaded needs no draft.
    setBaseline(
      draftChangeKey(effectiveContent, effectiveTitle, effectiveSubtitle, null)
    );

    hasInitializedRef.current = true;
  }, [
    articleData,
    decryptedContent,
    isEncryptedArticle,
    auth?.name,
    identifier,
    name,
    setBaseline,
  ]);

  // Offer an edit draft saved after the article was last published (or the
  // one opened from the drafts list).
  useEffect(() => {
    if (!draftId || !auth?.name || initialMarkdown === null) return;
    let cancelled = false;
    getDraft(auth.name, draftId).then((draft) => {
      if (cancelled) return;
      const openedFromDrafts =
        (location.state as { draftId?: string } | null)?.draftId === draftId;
      if (
        draft &&
        (openedFromDrafts || draft.updatedAt > (articleData?.timestamp ?? 0))
      ) {
        setDraftOffer(draft);
      }
      setDraftChecked(true);
    });
    return () => {
      cancelled = true;
    };
    // Checked once, when the article has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftId, auth?.name, initialMarkdown !== null]);

  const restoreDraft = () => {
    if (!draftOffer) return;
    // Take any pending change now, so the old editor hands nothing over later.
    editorRef.current?.getMarkdown();
    const draft = migrateLegacyDraft(draftOffer);
    imageStore.loadDraftRecord(draft.contentImages || {});
    let restoredCover: File | null = null;
    if (draft.coverImageData && draft.coverImageMimeType) {
      restoredCover = base64ToFile(
        draft.coverImageData,
        draft.coverImageFilename || 'cover',
        draft.coverImageMimeType
      );
      setCoverImage(restoredCover);
      setCoverImagePreview(URL.createObjectURL(restoredCover));
      setCoverImageCompressed(draftOffer.version === 2);
    }
    setTitle(draft.title);
    setSubtitle(draft.subtitle);
    setContent(draft.content);
    contentRef.current = draft.content;
    setInitialMarkdown(draft.content);
    setEditorKey(`${identifier}:${draft.updatedAt}`);
    draftCreatedAtRef.current = draft.createdAt;
    setBaseline(
      draftChangeKey(draft.content, draft.title, draft.subtitle, restoredCover),
      draft.updatedAt
    );
    setDraftOffer(null);
  };

  const discardDraft = () => {
    if (auth?.name && draftId) {
      deleteDraft(auth.name, draftId).catch((error) =>
        console.error('Error deleting draft:', error)
      );
    }
    setDraftOffer(null);
  };

  const handleUpdate = async () => {
    if (!isAuthor) {
      showError('You can only edit your own articles');
      return;
    }

    if (!title.trim()) {
      showError('Please enter a title for your article');
      return;
    }

    if (editorRef.current ? editorRef.current.isEmpty() : !content.trim()) {
      showError('Please add content to your article');
      return;
    }

    if (!coverImagePreview) {
      showError('Please upload a cover image');
      return;
    }

    if (!auth?.name || !identifierOperations) {
      showError('Authentication required');
      return;
    }

    let loadingId: string | undefined;

    try {
      setIsPublishing(true);
      loadingId = showLoading('Updating article on Qortal blockchain...');

      // Prepare media attachments for episodes (same logic as WritePage)
      let media: MediaAttachment[] = [];
      if (articleType === 'episode' && mediaFile) {
        const isReplacingEncryptedMedia =
          !!articleData?.groupId && existingMedia.length > 0;
        media = [
          {
            type: mediaFile.type,
            file: mediaFile.file,
            videoMetadata:
              mediaFile.type === 'video'
                ? videoMetadata || undefined
                : undefined,
            ...(isReplacingEncryptedMedia && {
              existingMedia: existingMedia[0],
              replaceWithNewFile: true,
            }),
          },
        ];
      }

      // Update article
      const shouldEncryptMetadata =
        !!articleData?.groupId &&
        !!articleData?.encryptedContent &&
        !articleData?.title;

      const markdown = editorRef.current?.getMarkdown() ?? content;
      const resultIdentifier = await publishArticle({
        title,
        subtitle,
        content: markdown,
        coverImage: coverImage || undefined,
        coverImageCompressed,
        media: media.length > 0 ? media : undefined,
        identifierOperations,
        userName: auth.name,
        newImages: imageStore,
        type: articleType,
        publishMultipleResources,
        addNewResources: lists.addNewResources,
        updateNewResources: lists.updateNewResources,
        existingIdentifier: identifier, // Pass the identifier to update existing article
        existingImages:
          (articleData?.images as any) || (decryptedContent?.images as any),
        existingCoverImage:
          !coverImage && existingCoverImage ? existingCoverImage : undefined,
        existingMedia: articleType === 'episode' ? existingMedia : undefined,
        groupId: articleData?.groupId,
        encryptMetadata: shouldEncryptMetadata,
        decryptedContent:
          isEncryptedArticle && decryptedContent?.content
            ? {
                content: decryptedContent.content,
                images: decryptedContent.images as any,
                media: decryptedContent.media as any,
              }
            : undefined,
      });

      // Delete draft after successful update
      // Don't let draft deletion errors prevent showing success
      autosave.stop();
      if (draftId && auth.name) {
        try {
          await deleteDraft(auth.name, draftId);
        } catch (error) {
          console.error(
            'Error deleting draft (article was updated successfully):',
            error
          );
          // Don't show error to user - article was updated successfully
        }
      }

      dismissToast(loadingId);
      showSuccess('Article updated successfully!');

      setTimeout(() => {
        navigate(`/article/${auth.name}/${resultIdentifier}`);
      }, 1000);
    } catch (error: any) {
      console.error('Error updating article:', error);
      if (loadingId) {
        dismissToast(loadingId);
      }
      showError(error.message || 'Failed to update article');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleCoverImageUpload = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (file && file.type.startsWith('image/')) {
      void setCover(file);
      event.target.value = '';
    }
  };

  const handleRemoveCoverImage = () => {
    if (coverImagePreview && coverImagePreview.startsWith('blob:')) {
      URL.revokeObjectURL(coverImagePreview);
    }
    setCoverImage(null);
    setCoverImagePreview('');
    setExistingCoverImage('');
  };

  const handleRemoveMedia = () => {
    setMediaFile(null);
    setVideoMetadata(null);
  };

  const handleSaveMetadata = (metadata: VideoMetadata) => {
    setVideoMetadata(metadata);
  };

  const handleCloseMetadataDialog = (saved: boolean) => {
    // If cancelled (not saved), remove the video file
    if (!saved && mediaFile?.type === 'video') {
      setMediaFile(null);
    }
    setShowMetadataDialog(false);
  };

  if (isLoading) {
    return (
      <EditorContainer>
        <EditorHeader>
          <Typography variant="h6" fontWeight={600}>
            Loading Article...
          </Typography>
        </EditorHeader>
        <LoadingContainer>
          <CircularProgress />
        </LoadingContainer>
      </EditorContainer>
    );
  }

  if (!resource || hasResource === false || !articleData) {
    return (
      <EditorContainer>
        <EditorHeader>
          <Typography variant="h6" fontWeight={600}>
            Article Not Found
          </Typography>
        </EditorHeader>
        <Container maxWidth="lg" sx={{ py: 4 }}>
          <Alert severity="error">
            Unable to load article. It may not exist or has been deleted.
          </Alert>
          <Button
            variant="contained"
            onClick={() => navigate('/')}
            sx={{ mt: 2 }}
          >
            Go Home
          </Button>
        </Container>
      </EditorContainer>
    );
  }

  if (!isAuthor) {
    return (
      <EditorContainer>
        <EditorHeader>
          <Typography variant="h6" fontWeight={600}>
            Unauthorized
          </Typography>
        </EditorHeader>
        <Container maxWidth="lg" sx={{ py: 4 }}>
          <Alert severity="warning">
            You can only edit your own articles. This article belongs to {name}.
          </Alert>
          <Button
            variant="contained"
            onClick={() => navigate(`/article/${name}/${identifier}`)}
            sx={{ mt: 2 }}
          >
            View Article
          </Button>
        </Container>
      </EditorContainer>
    );
  }

  return (
    <EditorContainer>
      <EditorHeader>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <IconButton onClick={() => navigate(-1)} size="small">
            <ArrowBack />
          </IconButton>
          <Typography variant="h6" fontWeight={600}>
            Edit {articleType === 'episode' ? 'Episode' : 'Article'}
          </Typography>
        </Box>
      </EditorHeader>

      <Box
        sx={{
          position: 'sticky',
          top: 64,
          zIndex: 10,
          borderBottom: 1,
          borderColor: 'divider',
          bgcolor: 'background.paper',
          boxShadow: (theme) =>
            theme.palette.mode === 'light'
              ? '0 1px 3px rgba(0, 0, 0, 0.05)'
              : '0 1px 3px rgba(0, 0, 0, 0.3)',
        }}
      >
        <Container maxWidth="lg">
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <Box />
            <Box
              sx={{
                display: 'flex',
                gap: { xs: 1, sm: 2 },
                flex: { xs: 1, sm: 'none' },
              }}
            >
              <PublishButton
                variant="outlined"
                aria-label="Preview"
                startIcon={<PreviewIcon />}
                onClick={() => {
                  editorRef.current?.getMarkdown(); // hands over pending typing
                  setPreviewOpen(true);
                }}
                sx={{
                  my: 1,
                  minWidth: { xs: 48, sm: 64 },
                  px: { xs: 1.5, sm: 3 },
                  '& .MuiButton-startIcon': {
                    ml: { xs: 0, sm: -0.5 },
                    mr: { xs: 0, sm: 1 },
                  },
                }}
              >
                {/* Icon only on phones, so three buttons fit one row */}
                <Box
                  component="span"
                  sx={{ display: { xs: 'none', sm: 'inline' } }}
                >
                  Preview
                </Box>
              </PublishButton>
              <DraftStatusButton
                store={autosave.store}
                onSave={() => void handleSaveDraft()}
                disabled={!!draftOffer}
                sx={{
                  my: 1,
                  flex: { xs: 1, sm: 'none' },
                  px: { xs: 1.5, sm: 3 },
                }}
              />
              <PublishButton
                variant="contained"
                startIcon={
                  isPublishing ? <CircularProgress size={20} /> : <Publish />
                }
                onClick={handleUpdate}
                disabled={isPublishing}
                sx={{
                  my: 1,
                  flex: { xs: 1, sm: 'none' },
                  px: { xs: 1.5, sm: 3 },
                  whiteSpace: 'nowrap',
                }}
              >
                {isPublishing ? (
                  'Updating...'
                ) : (
                  <>
                    Update
                    {/* "Update" only on phones, so three buttons fit */}
                    <Box
                      component="span"
                      sx={{ display: { xs: 'none', sm: 'inline' } }}
                    >
                      &nbsp;Article
                    </Box>
                  </>
                )}
              </PublishButton>
            </Box>
          </Box>
        </Container>
      </Box>

      <>
        <Container maxWidth="lg" sx={{ py: 4, pb: 12 }}>
          {draftOffer && (
            <Box sx={{ maxWidth: 800, margin: '0 auto' }}>
              <EditDraftOffer
                updatedAt={draftOffer.updatedAt}
                onRestore={restoreDraft}
                onDiscard={discardDraft}
              />
            </Box>
          )}
          {/* Locked until the saved changes are restored or discarded */}
          <Box
            inert={!!draftOffer}
            sx={{
              maxWidth: 800,
              margin: '0 auto',
              opacity: draftOffer ? 0.6 : 1,
            }}
          >
            {/* Cover Image */}
            <Box sx={{ mb: 3 }}>
              <Typography variant="subtitle2" gutterBottom fontWeight={600}>
                Cover Image *
              </Typography>
              {coverImagePreview ? (
                <CoverImagePreview>
                  <img src={coverImagePreview} alt="Cover" />
                  <RemoveCoverButton
                    onClick={handleRemoveCoverImage}
                    size="small"
                  >
                    <CloseIcon />
                  </RemoveCoverButton>
                </CoverImagePreview>
              ) : (
                <CoverImageContainer
                  elevation={0}
                  {...getCoverImageRootProps()}
                  sx={{
                    borderColor: isCoverImageDragActive
                      ? 'primary.main'
                      : undefined,
                    backgroundColor: isCoverImageDragActive
                      ? 'action.hover'
                      : undefined,
                  }}
                >
                  <input
                    ref={coverImageInputRef}
                    {...getCoverImageInputProps()}
                    onChange={handleCoverImageUpload}
                  />
                  <UploadIcon
                    sx={{ fontSize: 48, color: 'primary.main', mb: 2 }}
                  />
                  <Typography variant="h6" fontWeight={600} gutterBottom>
                    Upload Cover Image
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {isCoverImageDragActive
                      ? 'Drop your image here...'
                      : 'Click to browse or drag and drop your image here'}
                  </Typography>
                </CoverImageContainer>
              )}
            </Box>

            {/* Video/Audio for Episodes */}
            {articleType === 'episode' && (
              <Box sx={{ mb: 3 }}>
                <Typography variant="subtitle2" gutterBottom fontWeight={600}>
                  Media{' '}
                  {existingMedia.length > 0 ? '' : '(optional - keep existing)'}
                </Typography>

                {/* Show existing video */}
                {existingMedia.length > 0 && !mediaFile && (
                  <Paper
                    sx={{ p: 2, mb: 2, border: 1, borderColor: 'divider' }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      {existingMedia[0].mimeType?.startsWith('audio/') ? (
                        <AudioFileIcon
                          sx={{ fontSize: 40, color: 'primary.main' }}
                        />
                      ) : (
                        <VideocamIcon
                          sx={{ fontSize: 40, color: 'primary.main' }}
                        />
                      )}
                      <Box sx={{ flex: 1 }}>
                        <Typography variant="body1" fontWeight={600}>
                          Existing Media File
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {existingMedia[0].identifier}
                        </Typography>
                      </Box>
                      <Chip label="Saved" color="success" size="small" />
                    </Box>
                  </Paper>
                )}

                {/* Show new media file */}
                {mediaFile && (
                  <Paper
                    sx={{ p: 2, mb: 2, border: 1, borderColor: 'primary.main' }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      {mediaFile.type === 'video' ? (
                        <VideocamIcon
                          sx={{ fontSize: 40, color: 'primary.main' }}
                        />
                      ) : (
                        <AudioFileIcon
                          sx={{ fontSize: 40, color: 'primary.main' }}
                        />
                      )}
                      <Box sx={{ flex: 1 }}>
                        <Typography variant="body1" fontWeight={600}>
                          New {mediaFile.type === 'video' ? 'Video' : 'Audio'}{' '}
                          File
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {mediaFile.file.name}
                        </Typography>
                        {mediaFile.type === 'video' && !videoMetadata && (
                          <Button
                            size="small"
                            variant="outlined"
                            onClick={() => setShowMetadataDialog(true)}
                            sx={{ mt: 1 }}
                          >
                            Add Metadata
                          </Button>
                        )}
                        {videoMetadata && (
                          <Chip
                            label="Metadata Added"
                            color="success"
                            size="small"
                            sx={{ mt: 1 }}
                          />
                        )}
                      </Box>
                      <IconButton
                        onClick={handleRemoveMedia}
                        size="small"
                        color="error"
                      >
                        <CloseIcon />
                      </IconButton>
                    </Box>
                  </Paper>
                )}

                {/* Upload button with drag and drop */}
                <Box
                  {...getMediaRootProps()}
                  sx={{
                    mb: 2,
                    p: 3,
                    border: 2,
                    borderStyle: 'dashed',
                    borderRadius: 2,
                    borderColor: isMediaDragActive ? 'primary.main' : 'divider',
                    backgroundColor: isMediaDragActive
                      ? 'action.hover'
                      : 'background.paper',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    textAlign: 'center',
                    '&:hover': {
                      borderColor: 'primary.main',
                      backgroundColor: 'action.hover',
                    },
                  }}
                >
                  <input {...getMediaInputProps()} />
                  <UploadIcon
                    sx={{ fontSize: 40, color: 'primary.main', mb: 1 }}
                  />
                  <Typography variant="body1" fontWeight={600}>
                    {isMediaDragActive
                      ? 'Drop media file here'
                      : mediaFile
                        ? 'Replace Media File'
                        : existingMedia.length > 0
                          ? 'Replace Media File'
                          : 'Upload Media File'}
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mt: 0.5 }}
                  >
                    {isMediaDragActive
                      ? ''
                      : 'Click to browse or drag and drop your video/audio file here'}
                  </Typography>
                </Box>
              </Box>
            )}

            {/* Title */}
            <TitleField
              fullWidth
              placeholder="Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              variant="outlined"
              sx={{ mb: 2 }}
              {...byteLimitProps(title, TITLE_MAX_BYTES, 'title')}
            />

            {/* Subtitle */}
            <SubtitleField
              fullWidth
              placeholder="Subtitle (optional)"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              variant="outlined"
              sx={{ mb: 3 }}
              {...byteLimitProps(subtitle, SUBTITLE_MAX_BYTES, 'subtitle')}
            />

            {/* Content */}
            <Suspense fallback={<EditorSkeleton />}>
              {initialMarkdown !== null && (
                <ArticleEditor
                  key={editorKey}
                  ref={editorRef}
                  initialMarkdown={initialMarkdown}
                  resolveImage={resolveImage}
                  imageStore={imageStore}
                  onChange={handleContentChange}
                  onEdit={autosave.markEditing}
                  onSaveShortcut={() => void handleSaveDraft()}
                />
              )}
            </Suspense>
          </Box>
        </Container>
      </>

      <UnsavedChangesDialog autosave={autosave} />

      <ArticlePreviewDialog
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={title}
        subtitle={subtitle}
        coverUrl={coverImagePreview}
        markdown={content}
        resolveImage={resolveImage}
        media={
          previewOpen && (
            <>
              {/* Show video preview for new video uploads */}
              {mediaFile && mediaFile.type === 'video' && (
                <VideoPreviewStyled controls>
                  <source
                    src={URL.createObjectURL(mediaFile.file)}
                    type={mediaFile.file.type}
                  />
                </VideoPreviewStyled>
              )}

              {/* Show audio preview for new audio uploads */}
              {mediaFile && mediaFile.type === 'audio' && (
                <Box sx={{ mb: 3 }}>
                  <audio controls style={{ width: '100%' }}>
                    <source
                      src={URL.createObjectURL(mediaFile.file)}
                      type={mediaFile.file.type}
                    />
                  </audio>
                </Box>
              )}

              {/* Show existing video with VideoPlayer (only for video mimeType) */}
              {!mediaFile &&
                videosWithMetadata &&
                videosWithMetadata.length > 0 && (
                  <VideoPlayerContainer>
                    <VideoPlayer
                      videoRef={videoRef}
                      poster={
                        videosWithMetadata[0].metadata.videoImage
                          ? ensureImageDataUrl(
                              videosWithMetadata[0].metadata.videoImage
                            )
                          : undefined
                      }
                      qortalVideoResource={{
                        name: videosWithMetadata[0].metadata.videoReference
                          .name,
                        service: videosWithMetadata[0].metadata.videoReference
                          .service as Service,
                        identifier:
                          videosWithMetadata[0].metadata.videoReference
                            .identifier,
                      }}
                      autoPlay={false}
                      styling={{
                        progressSlider: {
                          thumbColor: 'white',
                          railColor: '',
                          trackColor: '#4285f4',
                        },
                      }}
                      {...(videosWithMetadata[0].key &&
                        videosWithMetadata[0].iv && {
                          encryption: {
                            encryptionType: 'streamed-v1',
                            iv: videosWithMetadata[0].iv,
                            key: videosWithMetadata[0].key,
                            mimeType:
                              videosWithMetadata[0].mimeType || 'video/mp4',
                          },
                        })}
                    />
                  </VideoPlayerContainer>
                )}

              {/* Show existing audio with AudioPlayerDisplay (only for audio mimeType) */}
              {!mediaFile &&
                audiosWithMetadata &&
                audiosWithMetadata.length > 0 &&
                audiosWithMetadata[0].metadata?.audioReference && (
                  <Box sx={{ mb: 3 }}>
                    <AudioPlayerDisplay
                      articleTitle={title}
                      audioMetadata={audiosWithMetadata[0].metadata}
                      encryptionKey={audiosWithMetadata[0].key}
                      encryptionIv={audiosWithMetadata[0].iv}
                      mimeType={audiosWithMetadata[0].mimeType}
                    />
                  </Box>
                )}
            </>
          )
        }
      />

      {/* Video Metadata Dialog */}
      <VideoMetadataDialog
        open={showMetadataDialog}
        onClose={handleCloseMetadataDialog}
        onSave={handleSaveMetadata}
        videoFile={mediaFile?.file ?? null}
        isEncrypted={!!articleData?.groupId}
      />
    </EditorContainer>
  );
};
