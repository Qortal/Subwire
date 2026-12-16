import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { styled } from '@mui/material/styles';
import {
  AppBar,
  Toolbar,
  Typography,
  Button,
  Box,
  Menu,
  MenuItem,
  Avatar,
  Tooltip,
  CircularProgress,
  Divider,
  IconButton,
  type PopoverActions,
} from '@mui/material';
import {
  Edit as EditIcon,
  Person as PersonIcon,
  KeyboardArrowDown as ArrowDownIcon,
  Explore as ExploreIcon,
  SettingsOutlined as SettingsIcon,
} from '@mui/icons-material';
import { useGlobal, showError, showSuccess, useAuth } from 'qapp-core';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { preferredNamesMapAtom } from '../../state/global/profile';
import { avatarUrl } from '../../utils/avatarUrl';
import { NameSwitchList } from '../NameSwitchList';
import {
  hubSupportsNotificationPermissionAtom,
  notificationPermissionAtom,
  notificationPermissionDeclinedByAddressAtom,
} from '../../state/global/system';
import {
  applyHubNotificationPermissionOutcome,
  requestHubNotificationPermissionOutcome,
} from '../../utils/hubNotificationPermissionRequest';
import {
  userNamesAtom,
  isLoadingUserNamesAtom,
} from '../../state/global/userNames';
import { useIsAccountLoading } from '../../hooks/useAccountStatus';
import { PUBLICATIONS_STATE } from '../../utils/homeLinks';
import { HeaderSearchButton, HeaderSearchField } from '../search/HeaderSearch';
import {
  WHATS_NEW_RELEASE,
  whatsNewSeenAtom,
} from '../../state/global/whatsNew';

import logoImg from '../../assets/subwirelogo.svg';

const StyledAppBar = styled(AppBar)(({ theme }) => ({
  backgroundColor: theme.palette.background.paper,
  boxShadow:
    theme.palette.mode === 'light'
      ? '0 1px 3px rgba(0, 0, 0, 0.05)'
      : '0 1px 3px rgba(0, 0, 0, 0.3)',
  borderBottom: `1px solid ${theme.palette.divider}`,
  backdropFilter: 'blur(10px)',
}));

const StyledToolbar = styled(Toolbar)(({ theme }) => ({
  display: 'flex',
  justifyContent: 'space-between',
  padding: theme.spacing(1, 3),
  [theme.breakpoints.down('md')]: {
    padding: theme.spacing(1, 2),
  },
}));

const Logo = styled(Link)(({ theme }) => ({
  fontWeight: 700,
  fontSize: '1.5rem',
  color: theme.palette.primary.main,
  textDecoration: 'none',
  cursor: 'pointer',
  letterSpacing: '-0.5px',
  whiteSpace: 'nowrap',
  wordBreak: 'normal',
  overflowWrap: 'normal',
  [theme.breakpoints.down('sm')]: {
    fontSize: '1.25rem',
  },
}));

const NavButtons = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(2),
  [theme.breakpoints.down('sm')]: {
    gap: theme.spacing(1),
  },
  // Small phones: keep the header within the screen
  '@media (max-width: 400px)': {
    gap: theme.spacing(0.5),
  },
}));

const WriteButton = styled(Button)(({ theme }) => ({
  borderRadius: 10,
  textTransform: 'none',
  fontWeight: 600,
  padding: theme.spacing(1, 3),
  boxShadow: 'none',
  '&:hover': {
    boxShadow:
      theme.palette.mode === 'light'
        ? '0 4px 12px rgba(99, 102, 241, 0.25)'
        : '0 4px 12px rgba(129, 140, 248, 0.3)',
  },
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(0.75, 1.5),
    minWidth: 'auto',
    '& .MuiButton-startIcon': {
      margin: 0,
    },
  },
}));

const SignInButton = styled(Button)(({ theme }) => ({
  borderRadius: 10,
  textTransform: 'none',
  fontWeight: 500,
  color: theme.palette.text.primary,
  '&:hover': {
    backgroundColor: theme.palette.action.hover,
  },
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(0.75, 1.5),
    fontSize: '0.875rem',
  },
}));

const ProfileButton = styled(Button)(({ theme }) => ({
  borderRadius: 10,
  textTransform: 'none',
  padding: theme.spacing(0.5, 1.5),
  minWidth: 'auto',
  color: theme.palette.text.primary,
  '&:hover': {
    backgroundColor: theme.palette.action.hover,
  },
  gap: theme.spacing(1),
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(0.5, 0.75),
    gap: theme.spacing(0.25),
  },
}));

/** Marks what's new until the user has opened What's New in Settings */
const NewDot = styled('span')(({ theme }) => ({
  display: 'inline-block',
  width: 8,
  height: 8,
  borderRadius: '50%',
  backgroundColor: theme.palette.primary.main,
  boxShadow: `0 0 0 2px ${theme.palette.background.paper}`,
}));

// On the avatar's top right corner
const avatarDotSx = {
  position: 'absolute',
  top: { xs: 5, sm: 4 },
  left: { xs: 28, sm: 38 },
} as const;

const visuallyHiddenSx = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
} as const;

export const Header = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { auth } = useGlobal();
  const { switchName } = useAuth();
  const isAccountLoading = useIsAccountLoading();
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const menuActionRef = useRef<PopoverActions>(null);
  const [showNameList, setShowNameList] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const [isEnablingHubNotifications, setIsEnablingHubNotifications] =
    useState(false);

  const [preferredNamesMap, setPreferredNamesMap] = useAtom(
    preferredNamesMapAtom
  );
  const [names] = useAtom(userNamesAtom);
  const [isLoadingNames] = useAtom(isLoadingUserNamesAtom);
  const setUserNames = useSetAtom(userNamesAtom);
  const setIsLoadingUserNames = useSetAtom(isLoadingUserNamesAtom);

  const hasWhatsNew = useAtomValue(whatsNewSeenAtom) !== WHATS_NEW_RELEASE;

  const hubSupportsNotificationPermission = useAtomValue(
    hubSupportsNotificationPermissionAtom
  );
  const notificationPermission = useAtomValue(notificationPermissionAtom);
  const setNotificationPermission = useSetAtom(notificationPermissionAtom);
  const setDeclinedByAddress = useSetAtom(
    notificationPermissionDeclinedByAddressAtom
  );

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
        setUserNames([]);
      } finally {
        setIsLoadingUserNames(false);
      }
    };

    fetchNames();
  }, [auth?.address, setUserNames, setIsLoadingUserNames]);

  const handleMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
    setShowNameList(false);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
    setShowNameList(false);
  };

  const handleShowNameList = () => {
    setShowNameList(true);
  };

  const handleBackToMenu = () => {
    setShowNameList(false);
  };

  // The name list is wider than the main menu: keep the menu inside the window.
  const updateMenuPosition = useCallback(() => {
    menuActionRef.current?.updatePosition();
  }, []);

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

    setIsAuthenticating(true);
    try {
      await auth.authenticateUser();
      showSuccess('Authentication successful');
    } catch (error) {
      console.error('Authentication failed:', error);
      showError('Failed to authenticate');
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleWriteClick = () => {
    if (!auth?.name) {
      // Show a helpful message or just navigate - they'll see the warning on WritePage
      navigate('/write');
    } else {
      navigate('/write');
    }
  };

  // Check if we're on the discover page
  const isOnDiscoverPage = location.pathname === '/discover';

  // With a name, the publications are on Home, under what to read next
  const handleExploreClick = () => {
    if (auth?.name) {
      // On Home it only jumps down to the list, so it adds no history entry:
      // Back would stay where the list is
      navigate('/', {
        state: PUBLICATIONS_STATE,
        replace: location.pathname === '/',
      });
    } else navigate('/discover');
  };

  const showEnableHubNotifications =
    Boolean(auth?.address) &&
    hubSupportsNotificationPermission === true &&
    !notificationPermission;

  const handleEnableHubNotifications = async () => {
    if (!auth?.address || isEnablingHubNotifications) return;
    const address = auth.address;
    setIsEnablingHubNotifications(true);
    try {
      setDeclinedByAddress((prev) => {
        const { [address]: _, ...rest } = prev;
        return rest;
      });
      const outcome = await requestHubNotificationPermissionOutcome();
      applyHubNotificationPermissionOutcome(
        address,
        outcome,
        setDeclinedByAddress,
        setNotificationPermission
      );
    } finally {
      setIsEnablingHubNotifications(false);
    }
  };

  return (
    <StyledAppBar position="sticky">
      <StyledToolbar>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Logo
            to="/"
            // On Home already: back to its top, which a link to the same
            // page doesn't do by itself
            onClick={() => {
              if (location.pathname === '/') {
                window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
              }
            }}
            sx={{ display: 'flex', alignItems: 'center' }}
          >
            <Box
              component="img"
              src={logoImg}
              alt="SubWire"
              sx={(theme) => ({
                height: 32,
                width: 'auto',
                display: 'block',
                marginRight: '5px',
                [theme.breakpoints.down('sm')]: { height: 24 },
              })}
            />
            <Box
              component="span"
              sx={{
                // Only the mark on narrow phones, so the buttons fit
                [auth?.address
                  ? '@media (max-width: 339.95px)'
                  : '@media (max-width: 439.95px)']: { display: 'none' },
              }}
            >
              SubWire
            </Box>
          </Logo>
          {showEnableHubNotifications && (
            <Button
              variant="text"
              size="small"
              onClick={handleEnableHubNotifications}
              disabled={isEnablingHubNotifications}
              startIcon={
                isEnablingHubNotifications ? (
                  <CircularProgress size={14} color="inherit" />
                ) : undefined
              }
              sx={{
                textTransform: 'none',
                fontWeight: 600,
                whiteSpace: 'nowrap',
                maxWidth: { xs: 140, sm: 'none' },
                fontSize: { xs: '0.75rem', sm: '0.8125rem' },
              }}
            >
              {isEnablingHubNotifications
                ? 'Enabling…'
                : 'Enable Hub notification'}
            </Button>
          )}
        </Box>

        <HeaderSearchField />

        <NavButtons>
          <HeaderSearchButton />
          {!auth?.address ? (
            <>
              {/* Show authenticate button when not authenticated at all */}
              {!isOnDiscoverPage && (
                <Button
                  variant="outlined"
                  startIcon={<ExploreIcon />}
                  onClick={() => navigate('/discover')}
                  aria-label="Explore"
                  sx={{
                    textTransform: 'none',
                    fontWeight: 600,
                    borderRadius: 2,
                    minWidth: { xs: 'auto', sm: 64 },
                    padding: { xs: '6px 12px', sm: '8px 16px' },
                    '& .MuiButton-startIcon': {
                      marginRight: { xs: 0, sm: 1 },
                    },
                  }}
                >
                  <Box sx={{ display: { xs: 'none', sm: 'block' } }}>
                    Explore
                  </Box>
                </Button>
              )}
              <SignInButton
                onClick={handleAuthenticate}
                disabled={isAuthenticating || isAccountLoading}
                startIcon={
                  isAuthenticating || isAccountLoading ? (
                    <CircularProgress size={16} color="inherit" />
                  ) : undefined
                }
              >
                {isAuthenticating || isAccountLoading
                  ? 'Authenticating...'
                  : 'Authenticate'}
              </SignInButton>
              <Tooltip title="Settings" arrow>
                <IconButton
                  aria-label={
                    hasWhatsNew ? "Settings, see what's new" : 'Settings'
                  }
                  onClick={() => navigate('/settings')}
                  sx={{
                    position: 'relative',
                    '@media (max-width: 339.95px)': { display: 'none' },
                  }}
                >
                  <SettingsIcon />
                  {hasWhatsNew && (
                    <NewDot sx={{ position: 'absolute', top: 6, right: 6 }} />
                  )}
                </IconButton>
              </Tooltip>
              <Tooltip
                title={
                  isAccountLoading
                    ? 'Loading your account…'
                    : !auth?.name
                      ? 'You need a Qortal name to publish'
                      : ''
                }
                arrow
              >
                <span>
                  <WriteButton
                    variant="contained"
                    startIcon={<EditIcon />}
                    onClick={handleWriteClick}
                    disabled={!auth?.name}
                    aria-label="Start Writing"
                  >
                    <Box sx={{ display: { xs: 'none', sm: 'block' } }}>
                      Start Writing
                    </Box>
                  </WriteButton>
                </span>
              </Tooltip>
            </>
          ) : (
            <>
              {/* User is authenticated - show write button and profile */}
              {!isOnDiscoverPage && (
                <Button
                  variant="outlined"
                  startIcon={<ExploreIcon />}
                  onClick={handleExploreClick}
                  aria-label="Explore"
                  sx={{
                    textTransform: 'none',
                    fontWeight: 600,
                    borderRadius: 2,
                    minWidth: { xs: 'auto', sm: 64 },
                    padding: { xs: '6px 12px', sm: '8px 16px' },
                    '& .MuiButton-startIcon': {
                      marginRight: { xs: 0, sm: 1 },
                    },
                  }}
                >
                  <Box sx={{ display: { xs: 'none', sm: 'block' } }}>
                    Explore
                  </Box>
                </Button>
              )}
              <Tooltip
                title={
                  isAccountLoading
                    ? 'Loading your account…'
                    : !auth?.name
                      ? 'You need a Qortal name to publish'
                      : ''
                }
                arrow
              >
                <span>
                  <WriteButton
                    variant="contained"
                    startIcon={<EditIcon />}
                    onClick={handleWriteClick}
                    disabled={!auth?.name || isAccountLoading}
                    aria-label="Write"
                  >
                    <Box sx={{ display: { xs: 'none', sm: 'block' } }}>
                      Write
                    </Box>
                  </WriteButton>
                </span>
              </Tooltip>
              <ProfileButton
                onClick={handleMenuOpen}
                disabled={isAccountLoading}
                aria-label={
                  hasWhatsNew ? 'Account menu, new in Settings' : 'Account menu'
                }
              >
                {isAccountLoading && (
                  <CircularProgress
                    size={24}
                    aria-label="Loading your account"
                  />
                )}
                <Avatar
                  src={auth?.name ? avatarUrl(auth.name) : undefined}
                  alt={auth?.name ? `${auth.name} avatar` : undefined}
                  sx={{ width: { xs: 28, sm: 32 }, height: { xs: 28, sm: 32 } }}
                  style={isAccountLoading ? { display: 'none' } : undefined}
                >
                  {auth?.name ? auth.name[0].toUpperCase() : <PersonIcon />}
                </Avatar>
                <ArrowDownIcon sx={{ fontSize: 20 }} />
                {hasWhatsNew && (
                  <NewDot sx={avatarDotSx}>
                    <Box component="span" sx={visuallyHiddenSx}>
                      New in Settings
                    </Box>
                  </NewDot>
                )}
              </ProfileButton>
              <Menu
                anchorEl={anchorEl}
                open={Boolean(anchorEl)}
                onClose={handleMenuClose}
                action={menuActionRef}
                PaperProps={{
                  sx: {
                    minWidth: 240,
                  },
                }}
              >
                {showNameList ? [
                  /* Name list view */
                  <MenuItem key="back" onClick={handleBackToMenu}>
                    <ArrowDownIcon
                      sx={{ fontSize: 16, mr: 1, transform: 'rotate(90deg)' }}
                    />
                    <Typography variant="body2">Back</Typography>
                  </MenuItem>,
                  <Divider key="divider1" />,
                  <NameSwitchList
                    key="names"
                    names={names}
                    currentName={auth?.name ?? undefined}
                    primaryName={auth?.primaryName ?? undefined}
                    isLoading={isLoadingNames}
                    disabled={isSwitching}
                    onSelect={handleNameSwitch}
                    onLayoutChange={updateMenuPosition}
                  />
                ] : [
                  /* Main menu view */
                  ...(auth?.name ? [
                    <MenuItem
                      key="current-name"
                      onClick={handleShowNameList}
                      sx={{ gap: 1.5 }}
                    >
                      <Avatar
                        src={avatarUrl(auth.name)}
                        alt=""
                        sx={{ width: 32, height: 32, fontSize: 15 }}
                      >
                        {auth.name.charAt(0).toUpperCase()}
                      </Avatar>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" fontWeight={600} noWrap>
                          @{auth.name}
                        </Typography>
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          component="div"
                        >
                          {names.length > 1
                            ? `Switch name (${names.length})`
                            : 'Switch name'}
                        </Typography>
                      </Box>
                      <ArrowDownIcon
                        sx={{ fontSize: 18, transform: 'rotate(-90deg)' }}
                      />
                    </MenuItem>,
                    <Divider key="divider2" />
                  ] : []),
                  <MenuItem
                    key="profile"
                    onClick={() => {
                      handleMenuClose();
                      navigate(`/author/${auth.name}`);
                    }}
                  >
                    Profile
                  </MenuItem>,
                      <MenuItem
                        key="my-publications"
                        onClick={() => {
                          handleMenuClose();
                          navigate('/my-publications');
                        }}
                      >
                        My Publications
                      </MenuItem>,
                  <Divider key="divider-settings" />,
                  <MenuItem
                    key="settings"
                    onClick={() => {
                      handleMenuClose();
                      navigate('/settings');
                    }}
                    aria-label={
                      hasWhatsNew ? "Settings, see what's new" : undefined
                    }
                    sx={{ gap: 1 }}
                  >
                    Settings
                    {hasWhatsNew && <NewDot />}
                    <SettingsIcon
                      fontSize="small"
                      sx={{ ml: 'auto', color: 'text.secondary' }}
                    />
                  </MenuItem>,
                ]}
              </Menu>
            </>
          )}
        </NavButtons>
      </StyledToolbar>
    </StyledAppBar>
  );
};
