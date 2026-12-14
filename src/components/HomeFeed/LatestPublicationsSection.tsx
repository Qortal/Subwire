import { useMemo } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { QortalMetadata, usePublish } from 'qapp-core';
import { useNavigate } from 'react-router-dom';
import { ArticleCard } from '../ArticleCard';
import { LoaderItem } from '../LoaderState';
import { useLatestPublications } from '../../hooks/useLatestPublications';
import { SERVICE_DOCUMENT } from '../../constants/qdn';
import { HomeSection } from './HomeSection';
import { useHiddenPublishers } from '../../hooks/useHiddenPublishers';

const SHOWN_PUBLICATIONS = 4;

const LatestPublicationItem = ({ metadata }: { metadata: QortalMetadata }) => {
  const { resource, isLoading } = usePublish(2, 'JSON', {
    service: SERVICE_DOCUMENT,
    name: metadata.name,
    identifier: metadata.identifier,
  });

  if (resource?.data && typeof resource.data === 'object') {
    return <ArticleCard qortalMetadata={metadata} data={resource.data} />;
  }
  return isLoading ? <LoaderItem /> : null;
};

export const LatestPublicationsSection = () => {
  const navigate = useNavigate();
  const { hidden, isHidden } = useHiddenPublishers();
  // Fetch a few extra when some publishers are hidden, to fill the section
  const { publications: latest, hasError } = useLatestPublications(
    hidden.length > 0 ? SHOWN_PUBLICATIONS * 3 : SHOWN_PUBLICATIONS
  );
  const publications = useMemo(
    () =>
      latest
        ?.filter((metadata) => !isHidden(metadata.name))
        .slice(0, SHOWN_PUBLICATIONS) ?? null,
    [latest, isHidden]
  );

  return (
    <HomeSection
      title="Latest publications"
      subtitle="Fresh essays and episodes from writers on Qortal"
      actionLabel="Explore more"
      onAction={() => navigate('/discover')}
    >
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 2.5,
          width: '100%',
        }}
      >
        {publications === null &&
          Array.from({ length: 2 }).map((_, index) => (
            <LoaderItem key={index} />
          ))}
        {publications?.map((metadata) => (
          <LatestPublicationItem
            key={`${metadata.name}/${metadata.identifier}`}
            metadata={metadata}
          />
        ))}
        {publications?.length === 0 && (
          <Box
            sx={{
              textAlign: 'center',
              py: 5,
              px: 2,
              border: 1,
              borderColor: 'divider',
              borderRadius: 3,
              bgcolor: 'background.paper',
            }}
          >
            <Typography variant="h6" fontWeight={600} gutterBottom>
              {hasError
                ? "Couldn't load the latest publications"
                : 'No publications yet'}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {hasError
                ? 'Please try again in a moment, or browse them all.'
                : 'Be the first to publish something!'}
            </Typography>
            <Button
              variant="outlined"
              onClick={() => navigate(hasError ? '/discover' : '/write')}
              sx={{ textTransform: 'none', fontWeight: 600 }}
            >
              {hasError ? 'Explore Publications' : 'Start Writing'}
            </Button>
          </Box>
        )}
      </Box>
    </HomeSection>
  );
};
