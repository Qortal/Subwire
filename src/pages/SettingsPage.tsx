import { useEffect, useId, useRef, useState } from 'react';
import { useAtom } from 'jotai';
import { styled, Theme } from '@mui/material/styles';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  IconButton,
  Snackbar,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
} from '@mui/material';
import {
  Close as CloseIcon,
  ExploreOutlined as DiscoverIcon,
  HistoryOutlined as HistoryIcon,
  MenuBookOutlined as ReadingIcon,
  NotificationsOutlined as NotificationsIcon,
} from '@mui/icons-material';
import {
  DEFAULT_READER_FONT_SCALE,
  READER_FONT_SCALES,
  readerFontScaleAtom,
  tocCollapsedAtom,
} from '../state/global/reader';
import {
  DISCOVER_SORTS,
  DISCOVER_TABS,
  DiscoverSort,
  discoverSelectedTabAtom,
} from '../state/global/discover';
import { useDiscoverSort } from '../hooks/useDiscoverSort';
import { useIsAccountLoading } from '../hooks/useAccountStatus';
import { WINDOW_SIZE } from '../hooks/usePublicationWindow';
import { recentSearchesAtom } from '../state/global/search';
import {
  RecentlyReadEntry,
  clearRecentlyRead,
  loadRecentlyRead,
  restoreRecentlyRead,
} from '../utils/recentlyRead';
import { useReadingProgressSetting } from '../hooks/useReadingProgressSetting';
import { useSubscriptionNotificationsSetting } from '../hooks/useSubscriptionNotificationsSetting';
import {
  SettingRow,
  SettingsSection,
} from '../components/settings/SettingsSection';
import { WhatsNewSection } from '../components/settings/WhatsNewSection';
import { HiddenPublishersSection } from '../components/settings/HiddenPublishersSection';

const PageHeader = styled(Box)(({ theme }) => ({
  backgroundColor: theme.palette.background.paper,
  borderBottom: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(4, 0),
  marginBottom: theme.spacing(4),
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(3, 0),
    marginBottom: theme.spacing(3),
  },
}));

const SIZE_LABELS: Record<number, string> = {
  0.9: 'Small',
  1: 'Default',
  1.15: 'Large',
  1.3: 'Larger',
};

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** A switch named by its row's label and described by its description. */
const SettingSwitch = ({
  checked,
  onChange,
  disabled,
  labelId,
  descriptionId,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  labelId: string;
  descriptionId: string;
}) => (
  <Switch
    checked={checked}
    disabled={disabled}
    onChange={(event) => onChange(event.target.checked)}
    slotProps={{
      input: {
        'aria-labelledby': labelId,
        'aria-describedby': descriptionId,
      },
    }}
  />
);

const useRowIds = () => {
  const id = useId();
  return { labelId: `${id}-label`, descriptionId: `${id}-description` };
};

interface UndoState {
  id: number;
  message: string;
  undo: () => void;
}

const ReadingSection = () => {
  const [storedScale, setScale] = useAtom(readerFontScaleAtom);
  const scale = READER_FONT_SCALES.includes(storedScale)
    ? storedScale
    : DEFAULT_READER_FONT_SCALE;
  const [tocCollapsed, setTocCollapsed] = useAtom(tocCollapsedAtom);
  const [showProgress, setShowProgress, hasAccount] =
    useReadingProgressSetting();
  const size = useRowIds();
  const toc = useRowIds();
  const progress = useRowIds();

  return (
    <SettingsSection title="Reading" icon={<ReadingIcon />}>
      <SettingRow
        stacked
        label="Article text size"
        labelId={size.labelId}
        descriptionId={size.descriptionId}
        description="You can also change it with A− and A+ above an article."
        control={
          <Box sx={{ width: '100%' }}>
            <ToggleButtonGroup
              exclusive
              color="primary"
              size="small"
              value={scale}
              onChange={(_, value: number | null) => {
                if (value !== null) setScale(value);
              }}
              aria-labelledby={size.labelId}
              sx={{
                flexWrap: 'wrap',
                '& .MuiToggleButton-root': {
                  textTransform: 'none',
                  fontWeight: 600,
                  px: 2,
                },
              }}
            >
              {READER_FONT_SCALES.map((value) => (
                <ToggleButton key={value} value={value}>
                  {SIZE_LABELS[value] ?? `${Math.round(value * 100)}%`}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
            <Typography
              aria-hidden
              sx={{
                mt: 1.5,
                fontSize: `${1.125 * scale}rem`,
                lineHeight: 1.8,
                color: 'text.secondary',
                transition: 'font-size 0.15s ease',
              }}
            >
              Articles will read like this.
            </Typography>
          </Box>
        }
      />
      <SettingRow
        label="Contents beside long articles"
        labelId={toc.labelId}
        descriptionId={toc.descriptionId}
        description="On wide screens, keep the list of sections open next to the article. You can minimize it while reading too."
        control={
          <SettingSwitch
            checked={!tocCollapsed}
            onChange={(checked) => setTocCollapsed(!checked)}
            {...toc}
          />
        }
      />
      <SettingRow
        label="Reading progress bar"
        labelId={progress.labelId}
        descriptionId={progress.descriptionId}
        description="A thin bar along the top of an article that fills as you read."
        control={
          <SettingSwitch
            checked={showProgress}
            onChange={setShowProgress}
            disabled={!hasAccount}
            {...progress}
          />
        }
      />
    </SettingsSection>
  );
};

const DiscoverSection = () => {
  const [storedTab, setTab] = useAtom(discoverSelectedTabAtom);
  const tab = DISCOVER_TABS[storedTab] ? storedTab : 0;
  const [sort, setSort, hasAccount] = useDiscoverSort();
  // No account yet while it loads: keep the usual description meanwhile
  const isAccountLoading = useIsAccountLoading();
  const ids = useRowIds();
  const sortIds = useRowIds();
  // On phones the choices don't fit in a row, so they stack
  const isPhone = useMediaQuery(
    (theme: Theme) => theme.breakpoints.down('sm'),
    { noSsr: true }
  );
  const orientation = isPhone ? 'vertical' : 'horizontal';

  return (
    <SettingsSection title="Publications" icon={<DiscoverIcon />}>
      <SettingRow
        stacked
        label="The list opens on"
        labelId={ids.labelId}
        descriptionId={ids.descriptionId}
        description="It also remembers the tab you used last."
        control={
          <ToggleButtonGroup
            exclusive
            color="primary"
            size="small"
            orientation={orientation}
            fullWidth={isPhone}
            value={tab}
            onChange={(_, value: number | null) => {
              if (value !== null) setTab(value);
            }}
            aria-labelledby={ids.labelId}
            sx={{
              flexWrap: 'wrap',
              '& .MuiToggleButton-root': {
                textTransform: 'none',
                fontWeight: 600,
                px: 2,
              },
            }}
          >
            {DISCOVER_TABS.map((label, index) => (
              <ToggleButton key={label} value={index}>
                {label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        }
      />
      <SettingRow
        stacked
        label="The list is sorted by"
        labelId={sortIds.labelId}
        descriptionId={sortIds.descriptionId}
        description={
          hasAccount || isAccountLoading
            ? `Trending, Most liked and Most commented rank the newest ${WINDOW_SIZE} publications. The list also remembers the order you used last.`
            : 'Sign in to keep an order for the list.'
        }
        control={
          <ToggleButtonGroup
            exclusive
            color="primary"
            size="small"
            orientation={orientation}
            fullWidth={isPhone}
            value={sort}
            disabled={!hasAccount}
            onChange={(_, value: DiscoverSort | null) => {
              if (value !== null) setSort(value);
            }}
            aria-labelledby={sortIds.labelId}
            aria-describedby={sortIds.descriptionId}
            sx={{
              flexWrap: 'wrap',
              '& .MuiToggleButton-root': {
                textTransform: 'none',
                fontWeight: 600,
                px: 2,
              },
            }}
          >
            {DISCOVER_SORTS.map(({ value, label }) => (
              <ToggleButton key={value} value={value}>
                {label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        }
      />
    </SettingsSection>
  );
};

const NotificationsSection = () => {
  const { supported, enabled, isBusy, setOn, hasAccount } =
    useSubscriptionNotificationsSetting();
  const ids = useRowIds();
  const description = !hasAccount
    ? 'Sign in to get alerts.'
    : supported === false
      ? "This version of Hub doesn't support app notifications."
      : supported === null
        ? 'Checking whether Hub supports notifications…'
        : 'Get a Hub notification when a writer you subscribe to publishes.';

  return (
    <SettingsSection title="Notifications" icon={<NotificationsIcon />}>
      <SettingRow
        label="New posts from your subscriptions"
        labelId={ids.labelId}
        descriptionId={ids.descriptionId}
        description={description}
        control={
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            {isBusy && <CircularProgress size={18} aria-label="Saving" />}
            <SettingSwitch
              checked={enabled}
              onChange={(checked) => void setOn(checked)}
              disabled={!hasAccount || supported !== true || isBusy}
              {...ids}
            />
          </Box>
        }
      />
    </SettingsSection>
  );
};

const HistorySection = ({
  onUndoable,
}: {
  onUndoable: (message: string, undo: () => void) => void;
}) => {
  const [entries, setEntries] = useState<RecentlyReadEntry[]>(() =>
    loadRecentlyRead()
  );
  const [recents, setRecents] = useAtom(recentSearchesAtom);
  const recentList = Array.isArray(recents) ? recents : [];
  const reading = useRowIds();
  const searches = useRowIds();

  const clearReading = () => {
    const previous = entries;
    clearRecentlyRead();
    setEntries([]);
    onUndoable('Continue reading cleared', () => {
      restoreRecentlyRead(previous);
      setEntries(loadRecentlyRead());
    });
  };

  const clearSearches = () => {
    const previous = recentList;
    setRecents([]);
    onUndoable('Recent searches cleared', () => setRecents(previous));
  };

  const clearButton = (
    count: number,
    onClick: () => void,
    ids: { labelId: string; descriptionId: string }
  ) => (
    <Button
      size="small"
      variant="outlined"
      color="inherit"
      disabled={count === 0}
      onClick={onClick}
      aria-labelledby={`${ids.labelId}-button ${ids.labelId}`}
      aria-describedby={ids.descriptionId}
      sx={{ textTransform: 'none', fontWeight: 600, borderColor: 'divider' }}
    >
      <span id={`${ids.labelId}-button`}>Clear</span>
    </Button>
  );

  return (
    <SettingsSection
      title="History"
      icon={<HistoryIcon />}
      description="Kept in this browser only. Nothing here is published."
    >
      <SettingRow
        label="Continue reading"
        labelId={reading.labelId}
        descriptionId={reading.descriptionId}
        description={
          entries.length
            ? `${plural(entries.length, 'publication', 'publications')} on Home, with how far you read`
            : 'Nothing remembered'
        }
        control={clearButton(entries.length, clearReading, reading)}
      />
      <SettingRow
        label="Recent searches"
        labelId={searches.labelId}
        descriptionId={searches.descriptionId}
        description={
          recentList.length
            ? plural(recentList.length, 'search', 'searches')
            : 'No recent searches'
        }
        control={clearButton(recentList.length, clearSearches, searches)}
      />
    </SettingsSection>
  );
};

/** App settings, saved in this browser. */
export const SettingsPage = () => {
  const { hasAccount } = useSubscriptionNotificationsSetting();
  const [undo, setUndo] = useState<UndoState | null>(null);
  const [undoOpen, setUndoOpen] = useState(false);
  const undoButtonRef = useRef<HTMLButtonElement>(null);

  // The Clear button is disabled once used, which drops the focus: hand it
  // to Undo instead
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => {
      const active = document.activeElement;
      if (!active || active === document.body) undoButtonRef.current?.focus();
    }, 50);
    return () => clearTimeout(timer);
  }, [undo]);

  useEffect(() => {
    const previous = document.title;
    document.title = 'Settings · SubWire';
    return () => {
      document.title = previous;
    };
  }, []);

  // Opened from a link to a section: bring it into view. Otherwise start
  // keyboard and screen reader users at the page heading, not back on the
  // account menu button.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (hash) document.getElementById(hash)?.scrollIntoView();
    else headingRef.current?.focus({ preventScroll: true });
  }, []);

  const handleUndoable = (message: string, run: () => void) => {
    setUndo((previous) => ({
      id: (previous?.id ?? 0) + 1,
      message,
      undo: run,
    }));
    setUndoOpen(true);
  };

  return (
    <>
      <PageHeader>
        <Container maxWidth="md">
          <Typography
            ref={headingRef}
            tabIndex={-1}
            variant="h4"
            component="h1"
            fontWeight={700}
            gutterBottom
            sx={{ outline: 'none' }}
          >
            Settings
          </Typography>
          <Typography variant="body1" color="text.secondary">
            Make SubWire work the way you like
          </Typography>
        </Container>
      </PageHeader>

      <Container
        maxWidth="md"
        sx={{
          pb: 8,
          display: 'flex',
          flexDirection: 'column',
          gap: { xs: 2, sm: 3 },
        }}
      >
        {!hasAccount && (
          <Alert severity="info" variant="outlined" sx={{ borderRadius: 2 }}>
            Sign in to change the settings kept for each account.
          </Alert>
        )}
        <WhatsNewSection />
        <ReadingSection />
        <DiscoverSection />
        <NotificationsSection />
        <HistorySection onUndoable={handleUndoable} />
        <HiddenPublishersSection canChange={hasAccount} />
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ textAlign: 'center', px: 2 }}
        >
          Settings are saved in this browser. Hidden publishers, alerts, the
          progress bar and the publications' order are kept for each account.
        </Typography>
      </Container>

      <Snackbar
        key={undo?.id}
        open={undoOpen}
        autoHideDuration={6000}
        onClose={(_, reason) => {
          if (reason !== 'clickaway') setUndoOpen(false);
        }}
        message={undo?.message}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        action={
          <>
            <Button
              ref={undoButtonRef}
              color="primary"
              size="small"
              onClick={() => {
                undo?.undo();
                setUndoOpen(false);
              }}
            >
              Undo
            </Button>
            <IconButton
              size="small"
              color="inherit"
              aria-label="Dismiss"
              onClick={() => setUndoOpen(false)}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </>
        }
      />
    </>
  );
};

export default SettingsPage;
