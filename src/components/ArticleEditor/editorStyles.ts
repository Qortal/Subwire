import type { CSSObject, Theme } from '@mui/material/styles';
import { articleBodyStyles } from '../../styles/articleBody';

/** Styles for the editing surface: the article body plus editor-only bits. */
export function editorContentStyles(theme: Theme): CSSObject {
  return {
    '& .ProseMirror': {
      ...articleBodyStyles(theme),
      outline: 'none',
      minHeight: '50vh',
      caretColor: theme.palette.primary.main,
      whiteSpace: 'pre-wrap',
      [theme.breakpoints.down('sm')]: {
        fontSize: '1rem', // 16px: no zoom on focus in iOS
      },
    },
    '& .ProseMirror p.is-editor-empty:first-of-type::before': {
      content: 'attr(data-placeholder)',
      float: 'left',
      height: 0,
      color: theme.palette.text.disabled,
      pointerEvents: 'none',
    },
    '& .ProseMirror img': {
      cursor: 'pointer',
    },
    '& .ProseMirror img.ProseMirror-selectednode': {
      outline: `2px solid ${theme.palette.primary.main}`,
      outlineOffset: 2,
    },
    '& .ProseMirror ul[data-loose] > li > p, & .ProseMirror ol[data-loose] > li > p':
      {
        margin: '0.5em 0',
      },
    '& .ProseMirror li > p': {
      marginTop: 0,
      marginBottom: 0,
    },
    '& .ProseMirror hr': {
      border: 'none',
      borderTop: `1px solid ${theme.palette.divider}`,
      margin: theme.spacing(4, 0),
    },
    '& .ProseMirror hr.ProseMirror-selectednode': {
      borderTopColor: theme.palette.primary.main,
    },
    '& .ProseMirror ul[data-type="taskList"]': {
      listStyle: 'none',
      paddingLeft: theme.spacing(0.5),
      '& li': {
        display: 'flex',
        alignItems: 'flex-start',
        gap: theme.spacing(1),
      },
      '& li > label': {
        flex: '0 0 auto',
        userSelect: 'none',
        marginTop: '0.35em',
      },
      '& li > div': {
        flex: '1 1 auto',
        minWidth: 0,
      },
    },
    '& .ProseMirror [data-markdown-block]': {
      border: `1px dashed ${theme.palette.divider}`,
      borderRadius: '8px',
      padding: theme.spacing(1),
      margin: theme.spacing(2, 0),
      overflowX: 'auto',
      '& .markdown-block-header': {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        fontSize: '0.75rem',
        color: theme.palette.text.secondary,
        marginBottom: theme.spacing(0.5),
      },
      '& .markdown-block-header button': {
        font: 'inherit',
        color: theme.palette.primary.main,
        background: 'none',
        border: `1px solid ${theme.palette.divider}`,
        borderRadius: '6px',
        padding: '2px 10px',
        cursor: 'pointer',
      },
      '& table': {
        borderCollapse: 'collapse',
      },
      '& th, & td': {
        border: `1px solid ${theme.palette.divider}`,
        padding: theme.spacing(0.5, 1),
      },
    },
    '& .ProseMirror [data-markdown-block].ProseMirror-selectednode': {
      borderColor: theme.palette.primary.main,
    },
  };
}
