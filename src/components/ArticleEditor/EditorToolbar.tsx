import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Box, IconButton, Paper, Tooltip } from '@mui/material';
import { styled } from '@mui/material/styles';
import {
  Code,
  DataObject,
  FormatBold,
  FormatItalic,
  FormatListBulleted,
  FormatListNumbered,
  FormatQuote,
  HorizontalRule,
  Image as ImageIcon,
  InsertLink,
  Redo,
  StrikethroughS,
  Undo,
} from '@mui/icons-material';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';

const Bar = styled(Paper)(({ theme }) => ({
  position: 'fixed',
  left: '50%',
  transform: 'translateX(-50%)',
  padding: theme.spacing(0.75, 1.5),
  display: 'flex',
  gap: theme.spacing(0.25),
  alignItems: 'center',
  flexWrap: 'nowrap',
  borderRadius: 10,
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor: theme.palette.background.paper,
  zIndex: 1000,
  boxShadow:
    theme.palette.mode === 'light'
      ? '0 4px 20px rgba(0, 0, 0, 0.15)'
      : '0 4px 20px rgba(0, 0, 0, 0.6)',
  maxWidth: 'calc(100vw - 32px)',
  overflowX: 'auto',
  overflowY: 'hidden',
  [theme.breakpoints.down('sm')]: {
    left: 0,
    right: 0,
    transform: 'none',
    maxWidth: '100vw',
    borderRadius: 0,
    borderLeft: 'none',
    borderRight: 'none',
    borderBottom: 'none',
    padding: theme.spacing(0.25, 0.5),
    boxShadow:
      theme.palette.mode === 'light'
        ? '0 -2px 12px rgba(0, 0, 0, 0.12)'
        : '0 -2px 12px rgba(0, 0, 0, 0.5)',
    '&::-webkit-scrollbar': { height: 3 },
    '&::-webkit-scrollbar-thumb': {
      background: theme.palette.divider,
      borderRadius: 2,
    },
  },
}));

const Divider = styled(Box)(({ theme }) => ({
  flex: '0 0 auto',
  width: 1,
  height: 24,
  backgroundColor: theme.palette.divider,
  margin: theme.spacing(0, 0.5),
}));

const isMac =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
const keys = (shortcut: string) =>
  shortcut
    .replace(/Mod/g, isMac ? '⌘' : 'Ctrl')
    .replace(/Alt/g, isMac ? '⌥' : 'Alt')
    .replace(/Shift/g, isMac ? '⇧' : 'Shift');

interface ToolButtonProps {
  label: string;
  shortcut?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}

function ToolButton({
  label,
  shortcut,
  active,
  disabled,
  onClick,
  children,
}: ToolButtonProps) {
  return (
    <Tooltip
      title={shortcut ? `${label} (${keys(shortcut)})` : label}
      disableInteractive
    >
      <span>
        <IconButton
          aria-label={label}
          aria-pressed={active}
          disabled={disabled}
          // Keep the focus (and the selection) in the editor.
          onMouseDown={(e) => e.preventDefault()}
          onClick={onClick}
          sx={{
            flex: '0 0 auto',
            width: { xs: 40, sm: 36 },
            height: { xs: 40, sm: 36 },
            borderRadius: 2,
            fontSize: '0.8rem',
            fontWeight: 700,
            color: active ? 'primary.main' : 'text.secondary',
            backgroundColor: active ? 'action.selected' : 'transparent',
            '& svg': { fontSize: 20 },
          }}
        >
          {children}
        </IconButton>
      </span>
    </Tooltip>
  );
}

/** Distance from the layout bottom to the top of the on-screen keyboard. */
function useKeyboardOffset(): number {
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () =>
      setOffset(
        Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop)))
      );
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return offset;
}

interface EditorToolbarProps {
  editor: Editor;
  sourceMode: boolean;
  onLink: () => void;
  onImages: (files: File[]) => void;
  onToggleSource: () => void;
}

export function EditorToolbar({
  editor,
  sourceMode,
  onLink,
  onImages,
  onToggleSource,
}: EditorToolbarProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const keyboardOffset = useKeyboardOffset();
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      canHeading: e.can().toggleHeading({ level: 2 }),
      bold: e.isActive('bold'),
      canBold: e.can().toggleBold(),
      italic: e.isActive('italic'),
      canItalic: e.can().toggleItalic(),
      strike: e.isActive('strike'),
      canStrike: e.can().toggleStrike(),
      code: e.isActive('code'),
      canCode: e.can().toggleCode(),
      bulletList: e.isActive('bulletList'),
      canBulletList: e.can().toggleBulletList(),
      orderedList: e.isActive('orderedList'),
      canOrderedList: e.can().toggleOrderedList(),
      blockquote: e.isActive('blockquote'),
      canBlockquote: e.can().toggleBlockquote(),
      codeBlock: e.isActive('codeBlock'),
      canCodeBlock: e.can().toggleCodeBlock(),
      link: e.isActive('link'),
      inCode: e.isActive('codeBlock'),
      canRule: e.can().setHorizontalRule(),
    }),
  });

  const chain = () => editor.chain().focus();
  const off = sourceMode;

  return (
    <Bar
      elevation={0}
      role="toolbar"
      aria-label="Formatting"
      sx={{ bottom: { xs: keyboardOffset, sm: 24 } }}
    >
      <ToolButton
        label="Undo"
        shortcut="Mod-Z"
        disabled={off || !s.canUndo}
        onClick={() => chain().undo().run()}
      >
        <Undo />
      </ToolButton>
      <ToolButton
        label="Redo"
        shortcut="Mod-Shift-Z"
        disabled={off || !s.canRedo}
        onClick={() => chain().redo().run()}
      >
        <Redo />
      </ToolButton>
      <Divider />
      <ToolButton
        label="Heading"
        shortcut="Mod-Alt-2"
        active={s.h2}
        disabled={off || !s.canHeading}
        onClick={() => chain().toggleHeading({ level: 2 }).run()}
      >
        H2
      </ToolButton>
      <ToolButton
        label="Subheading"
        shortcut="Mod-Alt-3"
        active={s.h3}
        disabled={off || !s.canHeading}
        onClick={() => chain().toggleHeading({ level: 3 }).run()}
      >
        H3
      </ToolButton>
      <Divider />
      <ToolButton
        label="Bold"
        shortcut="Mod-B"
        active={s.bold}
        disabled={off || !s.canBold}
        onClick={() => chain().toggleBold().run()}
      >
        <FormatBold />
      </ToolButton>
      <ToolButton
        label="Italic"
        shortcut="Mod-I"
        active={s.italic}
        disabled={off || !s.canItalic}
        onClick={() => chain().toggleItalic().run()}
      >
        <FormatItalic />
      </ToolButton>
      <ToolButton
        label="Strikethrough"
        shortcut="Mod-Shift-S"
        active={s.strike}
        disabled={off || !s.canStrike}
        onClick={() => chain().toggleStrike().run()}
      >
        <StrikethroughS />
      </ToolButton>
      <ToolButton
        label="Inline code"
        shortcut="Mod-E"
        active={s.code}
        disabled={off || !s.canCode}
        onClick={() => chain().toggleCode().run()}
      >
        <Code />
      </ToolButton>
      <Divider />
      <ToolButton
        label="Bullet list"
        shortcut="Mod-Shift-8"
        active={s.bulletList}
        disabled={off || !s.canBulletList}
        onClick={() => chain().toggleBulletList().run()}
      >
        <FormatListBulleted />
      </ToolButton>
      <ToolButton
        label="Numbered list"
        shortcut="Mod-Shift-7"
        active={s.orderedList}
        disabled={off || !s.canOrderedList}
        onClick={() => chain().toggleOrderedList().run()}
      >
        <FormatListNumbered />
      </ToolButton>
      <ToolButton
        label="Quote"
        shortcut="Mod-Shift-B"
        active={s.blockquote}
        disabled={off || !s.canBlockquote}
        onClick={() => chain().toggleBlockquote().run()}
      >
        <FormatQuote />
      </ToolButton>
      <ToolButton
        label="Code block"
        shortcut="Mod-Alt-C"
        active={s.codeBlock}
        disabled={off || !s.canCodeBlock}
        onClick={() => chain().toggleCodeBlock().run()}
      >
        <DataObject />
      </ToolButton>
      <Divider />
      <ToolButton
        label="Link"
        shortcut="Mod-K"
        active={s.link}
        disabled={off || s.inCode}
        onClick={onLink}
      >
        <InsertLink />
      </ToolButton>
      <ToolButton
        label="Image"
        disabled={off || s.inCode}
        onClick={() => fileRef.current?.click()}
      >
        <ImageIcon />
      </ToolButton>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (files.length) onImages(files);
        }}
      />
      <ToolButton
        label="Divider"
        disabled={off || !s.canRule}
        onClick={() => chain().setHorizontalRule().run()}
      >
        <HorizontalRule />
      </ToolButton>
      <Divider />
      <ToolButton
        label={sourceMode ? 'Back to the editor' : 'Edit as Markdown'}
        shortcut="Mod-Shift-M"
        active={sourceMode}
        onClick={onToggleSource}
      >
        MD
      </ToolButton>
    </Bar>
  );
}
