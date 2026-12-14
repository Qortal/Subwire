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
  FormControlLabel,
  Switch,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
} from '@mui/material';
import {
  Publish,
  Save as SaveIcon,
  Visibility as PreviewIcon,
  Close as CloseIcon,
  CloudUpload as UploadIcon,
  Videocam as VideocamIcon,
  AudioFile as AudioFileIcon,
  Lock as LockIcon,
  Info as InfoIcon,
} from '@mui/icons-material';
import { useDropzone } from 'react-dropzone';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import {
  useGlobal,
  showError,
  showSuccess,
  showLoading,
  dismissToast,
  usePublish,
} from 'qapp-core';
import {
  publishArticle,
  compressImage,
  VideoMetadata,
  MediaAttachment,
} from '../utils/articleQdn';
import { VideoMetadataDialog } from '../components/VideoMetadataDialog';
import {
  saveDraft,
  deleteDraft,
  generateDraftId,
  getDraft,
  migrateLegacyDraft,
} from '../utils/draftStorage';
import { fileToBase64, base64ToFile } from '../utils/mapHelpers';
import { useAtomValue } from 'jotai';
import {
  profileDataAtom,
  encryptionPreferenceAtom,
  encryptMetadataPreferenceAtom,
} from '../state/global/profile';
import { useGroupDetails } from '../hooks/useGroupDetails';
import { useAtom } from 'jotai';
import { useMediaInfo } from '../hooks/useMediaInfo';
import {
  buildQuitterArticleShareText,
  publishQuitterPost,
} from '../utils/quitterQdn';
import quitterLogo from '../assets/quitter.webp';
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
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(1.5, 2),
  },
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
  [theme.breakpoints.down('sm')]: {
    '& .MuiInputBase-root': {
      fontSize: '1.75rem',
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
  [theme.breakpoints.down('sm')]: {
    '& .MuiInputBase-root': {
      fontSize: '1.1rem',
    },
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
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(3),
    marginBottom: theme.spacing(2),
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

const MediaUploadZone = styled(Paper)(({ theme }) => ({
  border: `2px dashed ${theme.palette.divider}`,
  borderRadius: 16,
  padding: theme.spacing(6),
  textAlign: 'center',
  cursor: 'pointer',
  transition: 'all 0.3s cubic-bezier(0, 0, 0.2, 1)',
  backgroundColor: theme.palette.background.default,
  marginBottom: theme.spacing(3),
  '&:hover': {
    borderColor: theme.palette.primary.main,
    backgroundColor: theme.palette.action.hover,
    transform: 'translateY(-2px)',
  },
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(4),
    marginBottom: theme.spacing(2),
  },
}));

const MediaPreview = styled(Box)(({ theme }) => ({
  position: 'relative',
  marginBottom: theme.spacing(3),
  borderRadius: 12,
  overflow: 'hidden',
  backgroundColor: theme.palette.background.paper,
  border: `1px solid ${theme.palette.divider}`,
}));

const VideoPreviewStyled = styled('video')(({ theme }) => ({
  width: '100%',
  maxHeight: '500px',
  borderRadius: theme.spacing(2),
  marginBottom: theme.spacing(3),
  backgroundColor: theme.palette.background.default,
  border: `1px solid ${theme.palette.divider}`,
}));

// Helper function to get file extension
const getFileExtension = (file: File): string => {
  const fileName = file.name;
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot === -1) return '';
  return fileName.substring(lastDot + 1).toLowerCase();
};

export const WritePage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { type } = useParams<{ type: 'essay' | 'episode' }>();
  const { isHEVC } = useMediaInfo();
  const { auth, identifierOperations, lists } = useGlobal();
  const { publishMultipleResources } = usePublish();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [content, setContent] = useState('');
  const [coverImage, setCoverImage] = useState<File | null>(null);
  const [coverImagePreview, setCoverImagePreview] = useState<string>('');
  // The cover is compressed once when chosen, so drafts stay small.
  const [coverImageCompressed, setCoverImageCompressed] = useState(false);
  const [mediaFile, setMediaFile] = useState<{
    file: File;
    name: string;
    type: 'audio' | 'video';
  } | null>(null);
  const [videoMetadata, setVideoMetadata] = useState<VideoMetadata | null>(
    null
  );
  const [showMetadataDialog, setShowMetadataDialog] = useState(false);
  const editorRef = useRef<ArticleEditorHandle>(null);
  const imageStore = useMemo(() => createImageStore(), []);
  const resolveImage = useCallback(
    (ref: string) => imageStore.resolve(ref),
    [imageStore]
  );
  // The editor mounts once the draft (if any) is loaded.
  const [editorKey, setEditorKey] = useState<string | null>(null);
  const coverImageInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [draftId, setDraftId] = useState<string>('');
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const draftCreatedAtRef = useRef<number | null>(null);
  // The latest body, also once the editor has gone (saving on leaving).
  const contentRef = useRef('');
  const handleContentChange = useCallback((markdown: string) => {
    contentRef.current = markdown;
    setContent(markdown);
  }, []);

  // Quitter share dialog (post-publish)
  const [quitterDialogOpen, setQuitterDialogOpen] = useState(false);
  const [quitterPostText, setQuitterPostText] = useState('');
  const [isPostingToQuitter, setIsPostingToQuitter] = useState(false);
  const [publishedLocation, setPublishedLocation] = useState<{
    authorName: string;
    identifier: string;
  } | null>(null);

  // Publish options dialog (shown before publishing when user has a subscription group)
  const [publishOptionsOpen, setPublishOptionsOpen] = useState(false);

  // Get profile data to check for attached group
  const profileData = useAtomValue(profileDataAtom);
  const hasSubscriptionGroup = !!profileData?.groupId;

  // Fetch group details if user has a group attached
  const { groupDetails } = useGroupDetails(profileData?.groupId);

  // Persistent encryption preference
  const [encryptionPreferences, setEncryptionPreferences] = useAtom(
    encryptionPreferenceAtom
  );
  const userEncryptionKey = auth?.address || 'default';
  const [isEncrypted, setIsEncrypted] = useState(false);

  // Persistent metadata encryption preference
  const [encryptMetadataPreferences, setEncryptMetadataPreferences] = useAtom(
    encryptMetadataPreferenceAtom
  );
  const [encryptMetadata, setEncryptMetadata] = useState(false);

  // Track previous values to prevent infinite re-renders
  const prevEncryptionPreferencesRef = useRef<string>('');
  const prevEncryptMetadataPreferencesRef = useRef<string>('');

  // Load saved preference when component mounts or preferences/user changes
  useEffect(() => {
    const currentPreferencesString = JSON.stringify(encryptionPreferences);
    if (currentPreferencesString === prevEncryptionPreferencesRef.current) {
      return;
    }
    prevEncryptionPreferencesRef.current = currentPreferencesString;

    if (hasSubscriptionGroup && userEncryptionKey) {
      const savedPref = encryptionPreferences[userEncryptionKey];
      // Load saved preference or default to false

      setIsEncrypted(savedPref === true);
    } else {
      // Reset to false if no subscription group
      setIsEncrypted(false);
    }
  }, [hasSubscriptionGroup, userEncryptionKey, encryptionPreferences]);

  // Load saved metadata encryption preference
  useEffect(() => {
    const currentMetadataPreferencesString = JSON.stringify(encryptMetadataPreferences);
    if (currentMetadataPreferencesString === prevEncryptMetadataPreferencesRef.current) {
      return;
    }
    prevEncryptMetadataPreferencesRef.current = currentMetadataPreferencesString;

    if (hasSubscriptionGroup && userEncryptionKey && isEncrypted) {
      const savedMetadataPref = encryptMetadataPreferences[userEncryptionKey];
      // Load saved preference or default to false (keep metadata public)
      setEncryptMetadata(savedMetadataPref === true);
    } else {
      // Reset to false if no subscription or not encrypted
      setEncryptMetadata(false);
    }
  }, [
    hasSubscriptionGroup,
    userEncryptionKey,
    isEncrypted,
    encryptMetadataPreferences,
  ]);

  // Save preference to storage when toggle changes (but only if user made the change)
  const handleEncryptionToggle = (checked: boolean) => {
    setIsEncrypted(checked);
    if (hasSubscriptionGroup && userEncryptionKey) {
      setEncryptionPreferences((prev) => ({
        ...prev,
        [userEncryptionKey]: checked,
      }));
    }
    // Reset metadata encryption when turning off encryption
    if (!checked) {
      setEncryptMetadata(false);
    }

    // Handle video metadata based on encryption mode
    if (mediaFile?.type === 'video') {
      if (checked) {
        // Switching TO encrypted mode - auto-generate minimal metadata

        const nameWithoutExt = mediaFile.file.name.replace(/\.[^/.]+$/, '');
        setVideoMetadata({
          title: nameWithoutExt,
          description: '',
          category: 1, // Default category
          duration: undefined,
          videoImage: undefined,
          extracts: [],
          subcategory: undefined,
        });
      } else {
        // Switching TO public mode - prompt for video metadata if not already set
        if (!videoMetadata) {
          setShowMetadataDialog(true);
        }
      }
    }
  };

  // Save metadata encryption preference
  const handleMetadataEncryptionToggle = (checked: boolean) => {
    setEncryptMetadata(checked);
    if (hasSubscriptionGroup && userEncryptionKey && isEncrypted) {
      setEncryptMetadataPreferences((prev) => ({
        ...prev,
        [userEncryptionKey]: checked,
      }));
    }
  };

  // Writes the draft as it is now (autosave, Save Draft and on leaving)
  const writeDraft = async () => {
    if (!auth?.name || !draftId || !type) return;

    // Convert cover image to base64 if present
    let coverImageData: string | undefined;
    let coverImageFilename: string | undefined;
    let coverImageMimeType: string | undefined;

    if (coverImage) {
      coverImageData = await fileToBase64(coverImage);
      coverImageFilename = coverImage.name;
      coverImageMimeType = coverImage.type;
    }

    // The body's images, as base64
    const markdown = editorRef.current?.getMarkdown() ?? contentRef.current;
    const contentImages = await imageStore.toDraftRecord(markdown);

    draftCreatedAtRef.current ??= Date.now();
    await saveDraft(auth.name, {
      id: draftId,
      userName: auth.name,
      type: type as 'essay' | 'episode',
      version: 2,
      title,
      subtitle,
      content: markdown,
      coverImageData,
      coverImageFilename,
      coverImageMimeType,
      contentImages,
      createdAt: draftCreatedAtRef.current,
    });
  };

  const autosave = useDraftAutosave({
    enabled: !!auth?.name && !!draftId && !!type && editorKey !== null,
    changeKey: draftChangeKey(content, title, subtitle, coverImage),
    isEmpty:
      !title.trim() && !subtitle.trim() && !content.trim() && !coverImage,
    save: writeDraft,
    snapshot: () => {
      const body = editorRef.current?.getMarkdown() ?? contentRef.current;
      return {
        changeKey: draftChangeKey(body, title, subtitle, coverImage),
        isEmpty:
          !title.trim() && !subtitle.trim() && !body.trim() && !coverImage,
      };
    },
  });
  const { setBaseline } = autosave;

  // Manual save draft function (also Ctrl+S / Cmd+S in the editor)
  const handleSaveDraft = async () => {
    if (!auth?.name || !draftId || !type) {
      showError('Please log in to save drafts');
      return;
    }

    setIsSavingDraft(true);
    const saved = await autosave.saveNow(true);
    setIsSavingDraft(false);
    if (saved) {
      showSuccess('Draft saved successfully');
    } else {
      showError('Failed to save draft');
    }
  };

  // Load draft on mount if draftId is provided in URL state
  useEffect(() => {
    let cancelled = false;
    const loadDraftData = async () => {
      const state = location.state as { draftId?: string };
      if (state?.draftId && auth?.name) {
        const stored = await getDraft(auth.name, state.draftId);
        if (cancelled) return;
        if (stored) {
          // Old drafts point at dead blob: URLs; their images move to
          // draft refs here.
          const draft = migrateLegacyDraft(stored);
          setDraftId(draft.id);
          setTitle(draft.title);
          setSubtitle(draft.subtitle);
          setContent(draft.content);
          contentRef.current = draft.content;
          draftCreatedAtRef.current = draft.createdAt;
          let restoredCover: File | null = null;

          // Restore cover image from base64
          if (
            draft.coverImageData &&
            draft.coverImageFilename &&
            draft.coverImageMimeType
          ) {
            const file = base64ToFile(
              draft.coverImageData,
              draft.coverImageFilename,
              draft.coverImageMimeType
            );
            setCoverImage(file);
            setCoverImagePreview(URL.createObjectURL(file));
            setCoverImageCompressed(stored.version === 2);
            restoredCover = file;
          }

          // Restore the images inserted in the body
          imageStore.loadDraftRecord(draft.contentImages || {});
          setEditorKey(draft.id);
          // What was loaded is already saved.
          setBaseline(
            draftChangeKey(
              draft.content,
              draft.title,
              draft.subtitle,
              restoredCover
            )
          );

          // Note: Video/audio files are NOT restored from drafts
          // User will need to re-select their media file if any
          return;
        }
      }
      if (auth?.name && type) {
        // Generate new draft ID
        setDraftId((prev) => prev || generateDraftId(type));
      }
      setEditorKey((prev) => prev ?? 'new');
    };
    loadDraftData();
    return () => {
      cancelled = true;
    };
  }, [location.state, auth?.name, type, imageStore, setBaseline]);

  useEffect(() => () => imageStore.revokeAll(), [imageStore]);

  const validatePublish = (): boolean => {
    if (!title.trim()) {
      showError('Please enter a title for your article');
      return false;
    }

    if (editorRef.current ? editorRef.current.isEmpty() : !content.trim()) {
      showError('Please add content to your article');
      return false;
    }

    if (!coverImage) {
      showError('Please upload a cover image');
      return false;
    }

    if (type === 'episode' && !mediaFile) {
      showError('Please upload an audio or video file for your episode');
      return false;
    }

    // Video metadata is only required for PUBLIC videos, not encrypted ones
    if (
      type === 'episode' &&
      mediaFile?.type === 'video' &&
      !isEncrypted &&
      !videoMetadata
    ) {
      showError('Please add metadata for your video');
      return false;
    }

    if (!auth?.name) {
      showError('Please authenticate with a Qortal name to publish');
      return false;
    }

    if (!identifierOperations) {
      showError('Authentication required');
      return false;
    }

    return true;
  };

  const handlePublish = () => {
    if (!validatePublish()) return;

    if (hasSubscriptionGroup) {
      setPublishOptionsOpen(true);
    } else {
      handleConfirmPublish();
    }
  };

  const handleConfirmPublish = async () => {
    setPublishOptionsOpen(false);

    if (!auth?.name || !identifierOperations) return;

    let loadingId: string | undefined;

    try {
      setIsPublishing(true);
      loadingId = showLoading('Publishing to Qortal blockchain...');

      // Prepare media attachments for episodes
      let media: MediaAttachment[] | undefined;
      if (type === 'episode' && mediaFile) {
        media = [
          {
            type: mediaFile.type,
            file: mediaFile.file,
            // Include videoMetadata for ALL videos (encrypted and public)
            // Encrypted videos use auto-generated minimal metadata
            videoMetadata:
              mediaFile.type === 'video'
                ? videoMetadata || undefined
                : undefined,
          },
        ];
      }

      const markdown = editorRef.current?.getMarkdown() ?? content;
      const identifier = await publishArticle({
        title,
        subtitle,
        content: markdown,
        coverImage,
        coverImageCompressed,
        media,
        identifierOperations,
        userName: auth.name,
        newImages: imageStore,
        type: (type as 'essay' | 'episode') || 'essay',
        publishMultipleResources,
        addNewResources: lists.addNewResources,
        updateNewResources: lists.updateNewResources,
        groupId: isEncrypted ? profileData?.groupId : undefined,
        encryptMetadata: isEncrypted ? encryptMetadata : false,
      });

      // Delete draft after successful publish
      // Don't let draft deletion errors prevent showing success
      autosave.stop();
      if (draftId && auth.name) {
        try {
          await deleteDraft(auth.name, draftId);
        } catch (error) {
          console.error(
            'Error deleting draft (article was published successfully):',
            error
          );
        }
      }

      dismissToast(loadingId);

      showSuccess('Article published successfully!');
      const authorName = auth.name!;

      // Open Quitter share dialog with a pre-filled post (user can edit).
      setPublishedLocation({ authorName, identifier });
      setQuitterPostText(
        buildQuitterArticleShareText({
          title,
          authorName,
          identifier,
        })
      );
      setQuitterDialogOpen(true);
    } catch (error: any) {
      console.error('Error publishing article:', error);
      if (loadingId) {
        dismissToast(loadingId);
      }
      showError(error.message || 'Failed to publish article');
    } finally {
      setIsPublishing(false);
    }
  };

  const navigateToPublishedArticle = () => {
    if (!publishedLocation) return;
    navigate(
      `/publication/${publishedLocation.authorName}/${publishedLocation.identifier}`
    );
  };

  const handleViewPublishedArticle = () => {
    setQuitterDialogOpen(false);
    navigateToPublishedArticle();
  };

  const handlePostToQuitter = async () => {
    if (!auth?.name) {
      showError('Please authenticate with a Qortal name to post to Quitter');
      return;
    }
    if (!identifierOperations) {
      showError('Authentication required');
      return;
    }

    let loadId: string | undefined;
    try {
      setIsPostingToQuitter(true);
      loadId = showLoading('Posting to Quitter...');
      await publishQuitterPost({
        text: quitterPostText,
        coverImage: coverImage || undefined,
        identifierOperations,
        userName: auth.name,
        publishMultipleResources,
      });
      showSuccess('Posted to Quitter!');
      setQuitterDialogOpen(false);
      navigateToPublishedArticle();
    } catch (error) {
      console.error('Error posting to Quitter:', error);
      showError(
        error instanceof Error
          ? error.message
          : 'Failed to post to Quitter. Please try again.'
      );
    } finally {
      if (loadId) dismissToast(loadId);
      setIsPostingToQuitter(false);
    }
  };

  // Compress the cover once, when chosen (publish then uses it as is).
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

  const handleCoverImageUpload = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (file && file.type.startsWith('image/')) {
      void setCover(file);
      event.target.value = '';
    }
  };

  const handleCoverImageDrop = (files: File[]) => {
    const file = files[0];
    if (file && file.type.startsWith('image/')) {
      void setCover(file);
    }
  };

  const handleRemoveCoverImage = () => {
    if (coverImagePreview) {
      URL.revokeObjectURL(coverImagePreview);
    }
    setCoverImage(null);
    setCoverImagePreview('');
  };

  const handleMediaFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];

    if (file) {
      await processMediaFile(file);
      event.target.value = '';
    }
  };

  const processMediaFile = async (file: File) => {
    const isVideo = file.type.startsWith('video/');
    const isAudio = file.type.startsWith('audio/');

    if (isVideo || isAudio) {
      // Validate video file for unsupported formats (HEVC codec and MKV container)
      if (isVideo) {
        const notSupportedCodec = await isHEVC(file);
        const isMKV = getFileExtension(file) === 'mkv';
        const isUnsupportedFile = notSupportedCodec || isMKV;

        if (isUnsupportedFile) {
          if (notSupportedCodec) {
            showError(`${file.name} uses the unsupported encoding: HEVC`);
          }
          if (isMKV) {
            showError(
              `${file.name} uses the unsupported file container: MKV`
            );
          }
          return;
        }
      }

      setMediaFile({
        file,
        name: file.name,
        type: isVideo ? 'video' : 'audio',
      });

      // Open metadata dialog for all video files (encrypted and non-encrypted)
      if (isVideo) {
        setShowMetadataDialog(true);
      }
    }
  };

  const handleMediaFileDrop = async (files: File[]) => {
    const file = files[0];
    if (file) {
      await processMediaFile(file);
    }
  };

  const handleRemoveMediaFile = () => {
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

  // Dropzone for cover image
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

  // Dropzone for media files
  const {
    getRootProps: getMediaRootProps,
    getInputProps: getMediaInputProps,
    isDragActive: isMediaDragActive,
  } = useDropzone({
    onDrop: handleMediaFileDrop,
    accept: {
      'video/*': ['.mp4', '.mov', '.avi', '.webm'],
      'audio/*': ['.mp3', '.wav', '.ogg', '.m4a'],
    },
    multiple: false,
    noClick: false,
  });

  return (
    <EditorContainer>
      {/* Authentication Warning */}
      {!auth?.name && (
        <Alert
          severity="warning"
          sx={{
            m: { xs: 1.5, sm: 2 },
            fontSize: { xs: '0.8rem', sm: '0.875rem' },
          }}
        >
          You need to authenticate with a Qortal name to publish articles.
          Please log in to continue.
        </Alert>
      )}

      {/* Editor Header */}
      <EditorHeader>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Typography variant="h6" fontWeight={600}>
            New {type === 'episode' ? 'Episode' : 'Essay'}
          </Typography>
        </Box>
      </EditorHeader>

      {/* Tabs */}
      <Box
        sx={(theme) => ({
          position: { xs: 'relative', sm: 'sticky' },
          top: { xs: 0, sm: 64 },
          zIndex: 10,
          borderBottom: 1,
          borderColor: 'divider',
          bgcolor: 'background.paper',
          boxShadow:
            theme.palette.mode === 'light'
              ? '0 1px 3px rgba(0, 0, 0, 0.05)'
              : '0 1px 3px rgba(0, 0, 0, 0.3)',
        })}
      >
        <Container maxWidth="lg">
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'flex-end',
              alignItems: 'center',
              flexDirection: { xs: 'column', sm: 'row' },
              gap: { xs: 1, sm: 0 },
              py: { xs: 1, sm: 0 },
            }}
          >
            <Box
              sx={{
                display: 'flex',
                gap: { xs: 1, sm: 2 },
                width: { xs: '100%', sm: 'auto' },
                px: { xs: 2, sm: 0 },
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
                  fontSize: { xs: '0.875rem', sm: '1rem' },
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
              <PublishButton
                variant="outlined"
                startIcon={
                  isSavingDraft ? <CircularProgress size={20} /> : <SaveIcon />
                }
                onClick={handleSaveDraft}
                disabled={isSavingDraft || !auth?.name}
                sx={{
                  my: 1,
                  flex: { xs: 1, sm: 'none' },
                  fontSize: { xs: '0.875rem', sm: '1rem' },
                  px: { xs: 1.5, sm: 3 },
                }}
              >
                {isSavingDraft ? 'Saving...' : 'Save Draft'}
              </PublishButton>
              <PublishButton
                variant="contained"
                startIcon={
                  isPublishing ? <CircularProgress size={20} /> : <Publish />
                }
                onClick={handlePublish}
                disabled={isPublishing || !auth?.name}
                sx={{
                  my: 1,
                  flex: { xs: 1, sm: 'none' },
                  fontSize: { xs: '0.875rem', sm: '1rem' },
                  px: { xs: 1.5, sm: 3 },
                }}
              >
                {isPublishing ? 'Publishing...' : 'Publish'}
              </PublishButton>
            </Box>
          </Box>
        </Container>
      </Box>

      {/* Editor Content */}
      <>
        <Container
          maxWidth="lg"
          sx={{
            py: { xs: 2, sm: 4 },
            pb: { xs: 10, sm: 12 },
            px: { xs: 2, sm: 3 },
          }}
        >
          <Box sx={{ maxWidth: 800, margin: '0 auto' }}>
            {/* Media File Upload - Required for episodes */}
            {type === 'episode' && (
              <Box sx={{ mb: { xs: 2, sm: 3 } }}>
                <Typography
                  variant="subtitle2"
                  gutterBottom
                  fontWeight={600}
                  sx={{ fontSize: { xs: '0.875rem', sm: '0.875rem' } }}
                >
                  Audio/Video File *
                </Typography>
                {mediaFile ? (
                  <MediaPreview>
                    <Box
                      sx={{
                        p: { xs: 2, sm: 3 },
                        display: 'flex',
                        alignItems: 'center',
                        gap: 2,
                      }}
                    >
                      {mediaFile.type === 'video' ? (
                        <VideocamIcon
                          sx={{
                            fontSize: { xs: 32, sm: 40 },
                            color: 'primary.main',
                          }}
                        />
                      ) : (
                        <AudioFileIcon
                          sx={{
                            fontSize: { xs: 32, sm: 40 },
                            color: 'primary.main',
                          }}
                        />
                      )}
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography
                          variant="h6"
                          fontWeight={600}
                          sx={{ fontSize: { xs: '1rem', sm: '1.25rem' } }}
                        >
                          {mediaFile.type === 'video'
                            ? 'Video File'
                            : 'Audio File'}
                        </Typography>
                        <Typography
                          variant="body2"
                          color="text.secondary"
                          sx={{
                            fontSize: { xs: '0.8rem', sm: '0.875rem' },
                            wordBreak: 'break-word',
                          }}
                        >
                          {mediaFile.name}
                        </Typography>
                        {mediaFile.type === 'video' &&
                          !isEncrypted &&
                          !videoMetadata && (
                            <Button
                              size="small"
                              variant="outlined"
                              onClick={() => setShowMetadataDialog(true)}
                              sx={{
                                mt: 1,
                                fontSize: { xs: '0.75rem', sm: '0.875rem' },
                              }}
                            >
                              Add Metadata
                            </Button>
                          )}
                        {mediaFile.type === 'video' && isEncrypted && (
                          <Chip
                            label="Encrypted Video"
                            color="primary"
                            size="small"
                            sx={{
                              mt: 1,
                              fontSize: { xs: '0.7rem', sm: '0.8125rem' },
                            }}
                          />
                        )}
                        {videoMetadata && !isEncrypted && (
                          <Chip
                            label="Metadata Added"
                            color="success"
                            size="small"
                            sx={{
                              mt: 1,
                              fontSize: { xs: '0.7rem', sm: '0.8125rem' },
                            }}
                          />
                        )}
                      </Box>
                      <RemoveCoverButton
                        onClick={handleRemoveMediaFile}
                        size="small"
                      >
                        <CloseIcon fontSize="small" />
                      </RemoveCoverButton>
                    </Box>
                  </MediaPreview>
                ) : (
                  <MediaUploadZone
                    elevation={0}
                    {...getMediaRootProps()}
                    sx={{
                      borderColor: isMediaDragActive
                        ? 'primary.main'
                        : undefined,
                      backgroundColor: isMediaDragActive
                        ? 'action.hover'
                        : undefined,
                    }}
                  >
                    <input
                      ref={mediaInputRef}
                      {...getMediaInputProps()}
                      onChange={handleMediaFileUpload}
                    />
                    <UploadIcon
                      sx={{
                        fontSize: { xs: 40, sm: 48 },
                        color: 'primary.main',
                        mb: 2,
                      }}
                    />
                    <Typography
                      variant="h6"
                      fontWeight={600}
                      gutterBottom
                      sx={{ fontSize: { xs: '1rem', sm: '1.25rem' } }}
                    >
                      Upload Audio or Video
                    </Typography>
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{ fontSize: { xs: '0.8rem', sm: '0.875rem' } }}
                    >
                      {isMediaDragActive
                        ? 'Drop your file here...'
                        : 'Click to browse or drag and drop your file here'}
                    </Typography>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{
                        mt: 1,
                        display: 'block',
                        fontSize: { xs: '0.7rem', sm: '0.75rem' },
                      }}
                    >
                      Supported formats: MP3, WAV, MP4, MOV, AVI
                    </Typography>
                  </MediaUploadZone>
                )}
              </Box>
            )}

            {/* Cover Image Upload - Required for all types */}
            <Box sx={{ mb: { xs: 2, sm: 3 } }}>
              <Typography
                variant="subtitle2"
                gutterBottom
                fontWeight={600}
                sx={{ fontSize: { xs: '0.875rem', sm: '0.875rem' } }}
              >
                Cover Image *
              </Typography>
              {coverImagePreview ? (
                <CoverImagePreview>
                  <img src={coverImagePreview} alt="Cover" />
                  <RemoveCoverButton
                    onClick={handleRemoveCoverImage}
                    size="small"
                  >
                    <CloseIcon fontSize="small" />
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
                    id="cover-image-upload"
                    ref={coverImageInputRef}
                    {...getCoverImageInputProps()}
                    onChange={handleCoverImageUpload}
                  />
                  <UploadIcon
                    sx={{
                      fontSize: { xs: 40, sm: 48 },
                      color: 'primary.main',
                      mb: 2,
                    }}
                  />
                  <Typography
                    variant="h6"
                    fontWeight={600}
                    gutterBottom
                    sx={{ fontSize: { xs: '1rem', sm: '1.25rem' } }}
                  >
                    Upload Cover Image
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ fontSize: { xs: '0.8rem', sm: '0.875rem' } }}
                  >
                    {isCoverImageDragActive
                      ? 'Drop your image here...'
                      : 'Click to browse or drag and drop your image here'}
                  </Typography>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{
                      mt: 1,
                      display: 'block',
                      fontSize: { xs: '0.7rem', sm: '0.75rem' },
                    }}
                  >
                    Recommended: 1920x1080px or 16:9 aspect ratio
                  </Typography>
                </CoverImageContainer>
              )}
            </Box>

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
              {editorKey !== null && (
                <ArticleEditor
                  key={editorKey}
                  ref={editorRef}
                  initialMarkdown={content}
                  resolveImage={resolveImage}
                  imageStore={imageStore}
                  onChange={handleContentChange}
                  onSaveShortcut={handleSaveDraft}
                  saveStatus={autosave.statusText}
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
          previewOpen &&
          mediaFile?.type === 'video' &&
          mediaFile.file && (
            <VideoPreviewStyled controls>
              <source
                src={URL.createObjectURL(mediaFile.file)}
                type={mediaFile.file.type}
              />
            </VideoPreviewStyled>
          )
        }
      />

      {/* Video Metadata Dialog */}
      <VideoMetadataDialog
        open={showMetadataDialog}
        onClose={handleCloseMetadataDialog}
        onSave={handleSaveMetadata}
        videoFile={mediaFile?.file || null}
        isEncrypted={isEncrypted}
      />

      {/* Publish options dialog - shown before publishing when user has a subscription group */}
      <Dialog
        open={publishOptionsOpen}
        onClose={() => setPublishOptionsOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
            <LockIcon color="primary" />
            <Typography variant="h6" fontWeight={700}>
              Publishing Options
            </Typography>
          </Box>
        </DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 3 }}>
            Choose how you'd like to publish this article.
          </DialogContentText>

          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {/* Public / Encrypted toggle */}
            <Box
              sx={{
                p: 2,
                borderRadius: 2,
                backgroundColor: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(29, 155, 240, 0.1)'
                    : 'rgba(29, 155, 240, 0.05)',
                border: (theme) => `1px solid ${theme.palette.divider}`,
              }}
            >
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <LockIcon fontSize="small" color="primary" />
                  <Typography variant="subtitle2" fontWeight={600}>
                    Subscription Content
                  </Typography>
                  <Tooltip title="Publish this article encrypted for your subscription group members only">
                    <InfoIcon fontSize="small" color="action" />
                  </Tooltip>
                </Box>
                <FormControlLabel
                  control={
                    <Switch
                      checked={isEncrypted}
                      onChange={(e) => handleEncryptionToggle(e.target.checked)}
                      color="primary"
                    />
                  }
                  label={isEncrypted ? 'Encrypted' : 'Public'}
                />
              </Box>

              {/* Metadata encryption sub-toggle */}
              {isEncrypted && (
                <Box
                  sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 1,
                    p: 2,
                    backgroundColor: 'background.paper',
                    borderRadius: 2,
                    border: '1px solid',
                    borderColor: 'divider',
                    mt: 2,
                  }}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                      <Typography variant="body2" fontWeight={500}>
                        Also encrypt title, subtitle & cover image
                      </Typography>
                      <Tooltip title="By default, title, subtitle and cover image remain public for discovery. Enable this to encrypt everything.">
                        <InfoIcon fontSize="small" color="action" />
                      </Tooltip>
                    </Box>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={encryptMetadata}
                          onChange={(e) =>
                            handleMetadataEncryptionToggle(e.target.checked)
                          }
                          color="primary"
                          size="small"
                        />
                      }
                      label=""
                      sx={{ m: 0 }}
                    />
                  </Box>
                  <Alert severity={encryptMetadata ? 'warning' : 'info'} sx={{ py: 0.5 }}>
                    <Typography variant="caption">
                      {encryptMetadata
                        ? 'Article will be completely encrypted.'
                        : 'Title, subtitle and cover will be visible to everyone for discovery. Only content will be encrypted.'}
                    </Typography>
                  </Alert>
                </Box>
              )}

              {isEncrypted && groupDetails && (
                <Box sx={{ mt: 1.5 }}>
                  <Alert severity="info" sx={{ py: 0.5 }}>
                    <Typography variant="caption">
                      Only members of{' '}
                      <strong>{groupDetails.groupName}</strong> (
                      {groupDetails.memberCount || 0} subscribers) will be able
                      to read this article
                    </Typography>
                  </Alert>
                </Box>
              )}
            </Box>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setPublishOptionsOpen(false)}>Cancel</Button>
          <Button
            onClick={handleConfirmPublish}
            variant="contained"
            startIcon={<Publish />}
          >
            Publish
          </Button>
        </DialogActions>
      </Dialog>

      {/* Quitter share dialog (after successful publish) */}
      <Dialog
        open={quitterDialogOpen}
        onClose={handleViewPublishedArticle}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
            <Box
              component="img"
              src={quitterLogo}
              alt="Quitter"
              sx={{ width: 28, height: 28, borderRadius: 0.75 }}
            />
            <Typography variant="h6" fontWeight={700}>
              Share on Quitter?
            </Typography>
          </Box>
        </DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>
            Want to announce your new publication on Quitter? You can edit the
            text before posting.
          </DialogContentText>
          <TextField
            fullWidth
            multiline
            minRows={3}
            value={quitterPostText}
            onChange={(e) => setQuitterPostText(e.target.value)}
            placeholder="Write your Quitter post..."
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={handleViewPublishedArticle}>View article</Button>
          <Button
            onClick={handlePostToQuitter}
            variant="contained"
            disabled={isPostingToQuitter}
          >
            {isPostingToQuitter ? 'Posting...' : 'Post to Quitter'}
          </Button>
        </DialogActions>
      </Dialog>
    </EditorContainer>
  );
};
