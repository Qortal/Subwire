import { useState, useEffect, useRef, useCallback } from 'react';
import { styled } from '@mui/system';
import {
  Typography,
  Menu,
  CircularProgress,
  Avatar,
  type PopoverActions,
} from '@mui/material';
import PersonIcon from '@mui/icons-material/Person';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import { useGlobal, showError, showSuccess, useAuth } from 'qapp-core';
import { useNavigate } from 'react-router-dom';
import { useAtom, useSetAtom } from 'jotai';
import { preferredNamesMapAtom } from '../state/global/profile';
import { avatarUrl } from '../utils/avatarUrl';
import { NameSwitchList } from './NameSwitchList';
import {
  userNamesAtom,
  isLoadingUserNamesAtom,
} from '../state/global/userNames';

const NameSwitcherButton = styled('button')(({ theme }) => ({
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.spacing(1.5),
  padding: theme.spacing(1, 1.5),
  borderRadius: '10px',
  border: 'none',
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.08)'
      : 'rgba(0, 0, 0, 0.05)',
  cursor: 'pointer',
  transition: 'all 0.2s ease',
  '&:hover': {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(0, 0, 0, 0.08)',
  },
  '&:disabled': {
    opacity: 0.5,
    cursor: 'not-allowed',
  },
}));

const NameInfo = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: '10px',
  flex: 1,
  minWidth: 0,
});

const NameDetails = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  minWidth: 0,
  overflow: 'hidden',
});

const ArrowIcon = styled(KeyboardArrowDownIcon)(() => ({
  transition: 'transform 0.2s ease',
  flexShrink: 0,
}));

export function NameSwitcher() {
  const { auth } = useGlobal();
  const { switchName } = useAuth();
  const navigate = useNavigate();

  const [preferredNamesMap, setPreferredNamesMap] = useAtom(
    preferredNamesMapAtom
  );
  const [names] = useAtom(userNamesAtom);
  const [isLoading] = useAtom(isLoadingUserNamesAtom);
  const setUserNames = useSetAtom(userNamesAtom);
  const setIsLoadingUserNames = useSetAtom(isLoadingUserNamesAtom);
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const menuActionRef = useRef<PopoverActions>(null);
  const menuPaperRef = useRef<HTMLDivElement>(null);
  const [isSwitching, setIsSwitching] = useState(false);
  const menuOpen = Boolean(anchorEl);

  // Fetch names when component mounts or address changes
  useEffect(() => {
    const fetchNames = async () => {
      if (!auth?.address) {
        setUserNames([]);
        setIsLoadingUserNames(false);
        return;
      }

      setIsLoadingUserNames(true);
      try {
        const response = await fetch(`/names/address/${auth.address}`);
        if (!response.ok) {
          throw new Error('Failed to fetch names');
        }
        const data = await response.json();
        const fetchedNames = data?.map((item: any) => item?.name) || [];
        setUserNames(fetchedNames);
      } catch (error) {
        console.error('Error fetching names:', error);
        showError('Failed to load names');
        setUserNames([]);
      } finally {
        setIsLoadingUserNames(false);
      }
    };

    fetchNames();
  }, [auth?.address, setUserNames, setIsLoadingUserNames]);

  const handleMenuClick = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  // The menu opens above the button and keeps the tallest height it has had
  // while open. Searching only shrinks the list, and a shorter menu would
  // move its top, with the search field, down on every keystroke. When the
  // list grows (names loaded), the menu moves to stay attached to the button.
  const lockMenuHeight = useCallback(() => {
    const paper = menuPaperRef.current;
    if (paper) {
      paper.style.minHeight = `min(${paper.offsetHeight}px, calc(100% - 32px))`;
    }
  }, []);

  const updateMenuPosition = useCallback(() => {
    lockMenuHeight();
    menuActionRef.current?.updatePosition();
  }, [lockMenuHeight]);

  const handleNameSwitch = async (name: string) => {
    if (!switchName || name === auth?.name) {
      handleMenuClose();
      return;
    }

    setIsSwitching(true);
    try {
      await switchName(name);
      // Save the preferred name for this address
      if (auth?.address) {
        setPreferredNamesMap({
          ...preferredNamesMap,
          [auth.address]: name,
        });
      }

      showSuccess(`Switched to ${name}`);
      handleMenuClose();

      // Navigate to the author's profile page
      setTimeout(() => {
        navigate(`/author/${name}`);
      }, 100);
    } catch (error) {
      console.error('Error switching name:', error);
      showError('Failed to switch name');
    } finally {
      setIsSwitching(false);
    }
  };

  const handleAuthenticate = async () => {
    if (!auth) return;

    setIsSwitching(true);
    try {
      await auth.authenticateUser();
      showSuccess('Authentication successful');
    } catch (error) {
      console.error('Authentication failed:', error);
      showError('Failed to authenticate');
    } finally {
      setIsSwitching(false);
    }
  };

  // If user is not authenticated, show Authenticate button
  if (!auth?.address) {
    return (
      <NameSwitcherButton
        onClick={handleAuthenticate}
        disabled={isSwitching || auth?.isLoadingUser}
      >
        <NameInfo>
          <Avatar sx={{ width: 32, height: 32 }}>
            <PersonIcon sx={{ fontSize: '18px' }} />
          </Avatar>
          <NameDetails>
            <Typography
              variant="body2"
              fontWeight={600}
              sx={{
                fontSize: '13px',
                color: 'text.primary',
              }}
            >
              Authenticate
            </Typography>
            <Typography
              variant="caption"
              sx={{
                fontSize: '11px',
                color: 'text.secondary',
              }}
            >
              {auth?.isLoadingUser ? 'Loading...' : 'Required to publish'}
            </Typography>
          </NameDetails>
        </NameInfo>
        {isSwitching || auth?.isLoadingUser ? (
          <CircularProgress size={16} />
        ) : null}
      </NameSwitcherButton>
    );
  }

  // If user is authenticated but has no name
  if (!auth?.name) {
    return (
      <NameSwitcherButton
        onClick={async () => {
          try {
            await qortalRequest({
              action: 'OPEN_NEW_TAB',
              qortalLink: 'qortal://APP/names',
            });
          } catch (error) {
            console.error('Error opening new tab:', error);
          }
        }}
      >
        <NameInfo>
          <Avatar sx={{ width: 32, height: 32 }}>
            <PersonIcon sx={{ fontSize: '18px' }} />
          </Avatar>
          <NameDetails>
            <Typography
              variant="body2"
              fontWeight={600}
              sx={{
                fontSize: '13px',
                color: 'text.primary',
              }}
            >
              No Name
            </Typography>
            <Typography
              variant="caption"
              sx={{
                fontSize: '11px',
                color: 'text.secondary',
              }}
            >
              Name required to publish
            </Typography>
          </NameDetails>
        </NameInfo>
      </NameSwitcherButton>
    );
  }

  const currentName = auth.name;

  return (
    <>
      <NameSwitcherButton
        onClick={handleMenuClick}
        disabled={isSwitching}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
      >
        <NameInfo>
          <Avatar
            src={avatarUrl(currentName)}
            alt={`${currentName} avatar`}
            sx={{ width: 32, height: 32 }}
          >
            {currentName[0].toUpperCase()}
          </Avatar>
          <NameDetails>
            <Typography
              variant="body2"
              fontWeight={600}
              sx={{
                fontSize: '13px',
                color: 'text.primary',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                maxWidth: '120px',
              }}
            >
              @{currentName}
            </Typography>
            <Typography
              variant="caption"
              sx={{
                fontSize: '11px',
                color: 'text.secondary',
              }}
            >
              {isLoading
                ? 'Loading...'
                : names.length > 1
                  ? `${names.length} names`
                  : 'Switch name'}
            </Typography>
          </NameDetails>
        </NameInfo>
        {isSwitching ? (
          <CircularProgress size={16} />
        ) : (
          <ArrowIcon
            sx={{
              transform: menuOpen ? 'rotate(180deg)' : 'rotate(0deg)',
            }}
          />
        )}
      </NameSwitcherButton>

      <Menu
        anchorEl={anchorEl}
        open={menuOpen}
        onClose={handleMenuClose}
        action={menuActionRef}
        TransitionProps={{ onEntering: lockMenuHeight }}
        anchorOrigin={{
          vertical: 'top',
          horizontal: 'center',
        }}
        transformOrigin={{
          vertical: 'bottom',
          horizontal: 'center',
        }}
        PaperProps={{
          ref: menuPaperRef,
          sx: {
            borderRadius: '10px',
            boxShadow: (theme) =>
              theme.palette.mode === 'dark'
                ? '0 8px 24px rgba(0, 0, 0, 0.4)'
                : '0 8px 24px rgba(0, 0, 0, 0.15)',
            mt: -1,
          },
        }}
      >
        <NameSwitchList
          names={names}
          currentName={currentName}
          primaryName={auth?.primaryName ?? undefined}
          isLoading={isLoading}
          disabled={isSwitching}
          onSelect={handleNameSwitch}
          onLayoutChange={updateMenuPosition}
        />
      </Menu>
    </>
  );
}

