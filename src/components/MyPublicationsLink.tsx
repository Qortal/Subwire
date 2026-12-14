import { Button } from '@mui/material';
import { LibraryBooks as LibraryBooksIcon } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useGlobal } from 'qapp-core';

/** Link to the page where authors edit and delete what they've published. */
export const MyPublicationsLink = () => {
  const navigate = useNavigate();
  const { auth } = useGlobal();

  if (!auth?.name) return null;

  return (
    <Button
      variant="text"
      startIcon={<LibraryBooksIcon />}
      onClick={() => navigate('/my-publications')}
      sx={{ mt: 4, textTransform: 'none' }}
    >
      Edit or delete your published posts
    </Button>
  );
};
