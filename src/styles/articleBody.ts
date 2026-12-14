import type { CSSObject, Theme } from '@mui/material/styles';

/**
 * Typography of an article body, as the reading page shows it. The editor
 * uses the same styles so writing looks like the published article.
 */
export function articleBodyStyles(theme: Theme): CSSObject {
  const light = theme.palette.mode === 'light';
  return {
    width: '100%',
    minWidth: 0, // allow shrinking in flex so content can wrap
    overflowWrap: 'break-word',
    wordBreak: 'break-word',
    overflow: 'hidden',
    fontSize: '1.125rem',
    lineHeight: 1.8,
    color: theme.palette.text.primary,
    '& *': {
      maxWidth: '100%',
      overflowWrap: 'break-word',
      wordBreak: 'break-word',
    },
    '& p': {
      marginBottom: theme.spacing(3),
    },
    '& h2': {
      fontWeight: 700,
      fontSize: '1.75rem',
      marginTop: theme.spacing(5),
      marginBottom: theme.spacing(2),
    },
    '& h3': {
      fontWeight: 600,
      fontSize: '1.4rem',
      marginTop: theme.spacing(4),
      marginBottom: theme.spacing(2),
    },
    '& blockquote': {
      borderLeft: `4px solid ${theme.palette.primary.main}`,
      paddingLeft: theme.spacing(3),
      marginLeft: 0,
      fontStyle: 'italic',
      color: theme.palette.text.secondary,
    },
    '& code': {
      backgroundColor: light ? '#f5f5f5' : '#2a2a2a',
      padding: '2px 6px',
      borderRadius: 4,
      fontFamily: 'monospace',
      fontSize: '0.9em',
    },
    '& pre': {
      backgroundColor: light ? '#f5f5f5' : '#2a2a2a',
      padding: theme.spacing(2),
      borderRadius: theme.shape.borderRadius,
      overflow: 'auto',
      margin: theme.spacing(3, 0),
      fontSize: '0.9rem',
      lineHeight: 1.5,
    },
    '& pre code': {
      padding: 0,
      backgroundColor: 'transparent',
      fontSize: 'inherit',
    },
    '& img': {
      maxWidth: '100%',
      height: 'auto',
      display: 'block',
      margin: theme.spacing(3, 0),
      borderRadius: theme.spacing(1),
    },
    '& a': {
      color: light ? '#0f7ae5' : '#5eaeff',
      textDecoration: 'none',
      borderBottom: `1px solid ${light ? 'rgba(15, 122, 229, 0.4)' : 'rgba(94, 174, 255, 0.4)'}`,
      transition: 'color 0.2s ease, border-color 0.2s ease',
      '&:hover': {
        color: light ? '#0a5cb8' : '#91c8ff',
        borderBottomColor: light ? '#0a5cb8' : '#91c8ff',
      },
    },
  };
}
