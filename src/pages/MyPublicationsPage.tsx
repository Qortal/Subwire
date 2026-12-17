import { useState, useEffect, useCallback, useRef } from 'react';
import { styled } from '@mui/material/styles';
import {
  Container,
  Typography,
  Box,
  Button,
  Alert,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material';
import { Delete as DeleteIcon, Add as AddIcon } from '@mui/icons-material';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  useGlobal,
  showError,
  showSuccess,
  type QortalMetadata,
} from 'qapp-core';
import { useAtomValue } from 'jotai';
import { ENTITY_ARTICLE, ENTITY_ROOT } from '../utils/articleLabels';
import {
  deleteArticle,
  MediaNotResolvedError,
  type Article,
} from '../utils/articleQdn';
import { SERVICE_DOCUMENT } from '../constants/qdn';
import {
  isLoadingProfileAtom,
  profileDataAtom,
  profileNameAtom,
} from '../state/global/profile';
import {
  MyPublicationCard,
  type PublicationToDelete,
} from '../components/MyPublicationCard';
import {
  fetchMoreMyPublications,
  loadArticleJson,
  markPublicationDeleted,
  mergeNewestFirst,
} from '../utils/myPublications';

const PageHeader = styled(Box)(({ theme }) => ({
  backgroundColor: theme.palette.background.paper,
  borderBottom: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(4, 0),
  marginBottom: theme.spacing(4),
}));

const EmptyState = styled(Box)(({ theme }) => ({
  textAlign: 'center',
  padding: theme.spacing(8, 2),
  color: theme.palette.text.secondary,
}));

const EmptyStateIcon = styled(Box)(({ theme }) => ({
  fontSize: '4rem',
  marginBottom: theme.spacing(2),
  opacity: 0.5,
}));

export const MyPublicationsPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { auth, identifierOperations, lists } = useGlobal();
  const [selectedArticle, setSelectedArticle] =
    useState<PublicationToDelete | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // Why the attached media can't be found: the post didn't load or decrypt
  const [mediaProblem, setMediaProblem] = useState<'load' | 'decrypt' | null>(
    null
  );
  const [resources, setResources] = useState<QortalMetadata[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const isLoadingProfile = useAtomValue(isLoadingProfileAtom);
  const profileData = useAtomValue(profileDataAtom);
  const profileName = useAtomValue(profileNameAtom);
  // Group posts live under the group attached to the author's profile
  const groupId =
    auth?.name && profileName === auth.name ? profileData?.groupId : undefined;

  // Track previous values to prevent infinite re-renders
  const prevAuthNameRef = useRef<string>('');
  const prevIdentifierOperationsRef = useRef<string>('');
  const prevListsRef = useRef<string>('');
  const prevGroupIdRef = useRef<number | undefined>(undefined);
  // Only the latest fetch may set the list (a name switch can start two)
  const fetchCountRef = useRef(0);

  // Fetch user's articles using lists.fetchResourcesResultsOnly (like example app)
  const fetchArticles = useCallback(async () => {
    if (!auth?.name || !identifierOperations || !lists) {
      setResources([]);
      return;
    }

    const fetchNumber = ++fetchCountRef.current;

    try {
      setIsLoading(true);

      // Get the article identifier prefix
      const articlePrefix = await identifierOperations.buildSearchPrefix(
        ENTITY_ARTICLE,
        ENTITY_ROOT
      );

      if (!articlePrefix) {
        throw new Error('Failed to create article prefix');
      }

      // Episodes and group posts load alongside public essays
      const moreResourcesRequest = fetchMoreMyPublications(
        lists,
        identifierOperations,
        auth.name,
        groupId
      );

      // Fetch all articles by this user
      const articleResources = await lists.fetchResourcesResultsOnly({
        identifier: articlePrefix,
        service: SERVICE_DOCUMENT,
        name: auth.name,
        exactMatchNames: true,
        limit: 0, // Get all articles
        prefix: true,
      });

      const moreResources = await moreResourcesRequest;
      if (fetchNumber !== fetchCountRef.current) return;
      setResources(mergeNewestFirst(articleResources || [], moreResources));
    } catch (error) {
      console.error('Error fetching articles:', error);
      if (fetchNumber !== fetchCountRef.current) return;
      showError('Failed to load articles');
      setResources([]);
    } finally {
      if (fetchNumber === fetchCountRef.current) setIsLoading(false);
    }
  }, [auth?.name, identifierOperations, lists, groupId]);

  // Fetch articles on mount and when user changes
  useEffect(() => {
    // Wait for the profile, which tells which group to search
    if (isLoadingProfile) return;

    const currentAuthName = auth?.name || '';
    const currentIdentifierOperations = identifierOperations ? 'present' : '';
    const currentLists = lists ? 'present' : '';

    if (
      currentAuthName === prevAuthNameRef.current &&
      currentIdentifierOperations === prevIdentifierOperationsRef.current &&
      currentLists === prevListsRef.current &&
      groupId === prevGroupIdRef.current
    ) {
      return;
    }

    prevAuthNameRef.current = currentAuthName;
    prevIdentifierOperationsRef.current = currentIdentifierOperations;
    prevListsRef.current = currentLists;
    prevGroupIdRef.current = groupId;

    fetchArticles();
  }, [
    auth?.name,
    identifierOperations,
    lists,
    fetchArticles,
    groupId,
    isLoadingProfile,
  ]);

  const handleDeleteConfirm = async (postOnly = false) => {
    if (!selectedArticle || !lists) return;

    const { metadata } = selectedArticle;

    try {
      setDeletingId(metadata.identifier);

      // Same as the article page: also deletes attached video and audio
      const articleData =
        selectedArticle.data ?? (await loadArticleJson(metadata));
      if (!articleData && !postOnly) {
        // Without the post's details its media can't be found, so ask first
        setMediaProblem('load');
        return;
      }
      try {
        await deleteArticle(
          metadata,
          articleData ?? ({} as Article),
          lists.deleteResource,
          { requireMedia: !postOnly }
        );
      } catch (error) {
        if (!(error instanceof MediaNotResolvedError)) throw error;
        // A group post that can't be decrypted: nothing was deleted, so ask
        setMediaProblem('decrypt');
        return;
      }

      showSuccess('Article deleted successfully');
      setDeleteDialogOpen(false);
      setSelectedArticle(null);
      setMediaProblem(null);

      // Core may still list it for a while, so drop it here instead of refetching
      markPublicationDeleted(metadata);
      setResources((prev) =>
        prev.filter(
          (resource) =>
            resource.identifier !== metadata.identifier ||
            resource.name !== metadata.name
        )
      );
    } catch (error: any) {
      console.error('Error deleting article:', error);
      showError(error.message || 'Failed to delete article');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteCancel = () => {
    if (deletingId) return;
    setDeleteDialogOpen(false);
    setSelectedArticle(null);
    setMediaProblem(null);
  };

  const handleCardClick = useCallback(
    (article: QortalMetadata) => {
      navigate(`/article/${article.name}/${article.identifier}`, {
        state: { from: location.pathname },
      });
    },
    [navigate, location.pathname]
  );

  const handleEdit = useCallback(
    (article: QortalMetadata) => {
      navigate(`/edit/${article.name}/${article.identifier}`);
    },
    [navigate]
  );

  const handleDeleteRequest = useCallback(
    (publication: PublicationToDelete) => {
      setSelectedArticle(publication);
      setMediaProblem(null);
      setDeleteDialogOpen(true);
    },
    []
  );

  if (!auth?.name) {
    return (
      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Alert severity="warning">
          Please authenticate with a Qortal name to view your publications.
        </Alert>
      </Container>
    );
  }

  return (
    <>
      <PageHeader>
        <Container maxWidth="lg">
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 2,
            }}
          >
            <Box>
              <Typography variant="h4" fontWeight={700} gutterBottom>
                My Publications
              </Typography>
              <Typography variant="body1" color="text.secondary">
                Manage your articles and episodes
              </Typography>
            </Box>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => navigate('/write')}
              sx={{ textTransform: 'none', borderRadius: 2 }}
            >
              New Article
            </Button>
          </Box>
        </Container>
      </PageHeader>

      <Container maxWidth="lg" sx={{ pb: 8 }}>
        {isLoading || isLoadingProfile ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
            <CircularProgress />
          </Box>
        ) : resources.length === 0 ? (
          <EmptyState>
            <EmptyStateIcon>📝</EmptyStateIcon>
            <Typography variant="h5" fontWeight={600} gutterBottom>
              No Publications Yet
            </Typography>
            <Typography variant="body1" sx={{ mb: 3 }}>
              Start writing your first article or episode
            </Typography>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => navigate('/write')}
              sx={{ textTransform: 'none' }}
            >
              Create Your First Article
            </Button>
          </EmptyState>
        ) : (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, 1fr)',
                md: 'repeat(3, 1fr)',
              },
              gap: 3,
            }}
          >
            {resources.map((article) => (
              <Box key={article.identifier}>
                <MyPublicationCard
                  article={article}
                  onOpen={handleCardClick}
                  onEdit={handleEdit}
                  onDelete={handleDeleteRequest}
                />
              </Box>
            ))}
          </Box>
        )}
      </Container>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={deleteDialogOpen}
        onClose={handleDeleteCancel}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          {selectedArticle?.type === 'episode'
            ? 'Delete Episode?'
            : 'Delete Article?'}
        </DialogTitle>
        <DialogContent>
          <Typography>
            {selectedArticle?.title
              ? `Are you sure you want to delete "${selectedArticle.title}"?`
              : 'Are you sure you want to delete this post?'}{' '}
            Any video or audio attached to it will be deleted too. This action
            cannot be undone.
          </Typography>
          {mediaProblem && (
            <Alert severity="warning" sx={{ mt: 2 }}>
              {mediaProblem === 'decrypt'
                ? "We couldn't decrypt this post"
                : "We couldn't load this post's details"}
              , so any video or audio attached to it can't be found. You can try
              again, or delete just the post. Its video or audio will then stay
              published, and can't be found to delete later.
            </Alert>
          )}
        </DialogContent>
        <DialogActions
          sx={{
            flexWrap: 'wrap',
            gap: 1,
            '& > :not(style) ~ :not(style)': { ml: 0 },
            '& .MuiButton-root': { whiteSpace: 'nowrap' },
          }}
        >
          <Button onClick={handleDeleteCancel} disabled={!!deletingId}>
            Cancel
          </Button>
          {mediaProblem && (
            <Button
              onClick={() => handleDeleteConfirm(true)}
              color="error"
              disabled={!!deletingId}
            >
              Delete post only
            </Button>
          )}
          <Button
            onClick={() => handleDeleteConfirm()}
            color="error"
            variant="contained"
            disabled={!!deletingId}
            startIcon={
              deletingId ? <CircularProgress size={16} /> : <DeleteIcon />
            }
          >
            {deletingId ? 'Deleting...' : mediaProblem ? 'Try again' : 'Delete'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};
