import { IconButton, InputAdornment } from '@mui/material';
import { ArrowForward as ArrowForwardIcon } from '@mui/icons-material';

interface MobileSearchAdornmentProps {
  onSearch: () => void;
  disabled: boolean;
}

// Search button inside the search field, shown only on phones where the
// separate Search button is hidden to keep the header short.
export function MobileSearchAdornment({
  onSearch,
  disabled,
}: MobileSearchAdornmentProps) {
  return (
    <InputAdornment position="end" sx={{ display: { xs: 'flex', sm: 'none' } }}>
      <IconButton
        aria-label="Search"
        edge="end"
        onClick={onSearch}
        disabled={disabled}
      >
        <ArrowForwardIcon />
      </IconButton>
    </InputAdornment>
  );
}
