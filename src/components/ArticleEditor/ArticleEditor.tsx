// The article body editor: formatting shows while typing, and the article is
// still stored as the Markdown SubWire, Torq and every reader expect.
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Box,
  Button,
  CircularProgress,
  ClickAwayListener,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Snackbar,
  Alert,
  Paper,
  Popper,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { DeleteOutline } from '@mui/icons-material';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import type { Editor, JSONContent } from '@tiptap/core';
import { NodeSelection, type Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { showError } from 'qapp-core';
import { createSubwireExtensions } from './extensions';
import {
  BLANK_IMAGE,
  looksLikeMarkdown,
  parseSubwireMarkdown,
  toSubwireMarkdown,
} from './markdown';
import type { ImageStore } from './imageStore';
import {
  cleanPastedHtml,
  describePastedHtml,
  droppedImagesNotice,
} from './pasteHtml';
import { EditorToolbar } from './EditorToolbar';
import { LinkDialog } from './LinkDialog';
import { editorContentStyles } from './editorStyles';

export interface EditorStats {
  words: number;
  characters: number;
  minutes: number;
}

export interface ArticleEditorHandle {
  /** The current Markdown (synchronous; flushes any pending change). */
  getMarkdown(): string;
  isEmpty(): boolean;
  focus(): void;
}

export interface ArticleEditorProps {
  initialMarkdown: string;
  resolveImage: (ref: string) => string | null;
  imageStore: ImageStore;
  onChange: (markdown: string) => void;
  onStats?: (stats: EditorStats) => void;
  onSaveShortcut?: () => void;
  placeholder?: string;
  /** A change has started; onChange follows once typing pauses. */
  onEdit?: () => void;
}

const CHANGE_DELAY = 700;

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function dataUrlToFile(dataUrl: string): File | null {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  if (!match) return null;
  const mimeType = match[1] || 'image/png';
  try {
    let bytes: Uint8Array;
    if (match[2]) {
      const raw = atob(match[3]);
      bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    } else {
      bytes = new TextEncoder().encode(decodeURIComponent(match[3]));
    }
    const ext = mimeType.split('/')[1]?.split('+')[0] || 'png';
    return new File([bytes], `image.${ext}`, { type: mimeType });
  } catch {
    return null;
  }
}

// The picture behind another page's blob: URL: SubWire's reader or another
// SubWire tab. It can be read while that page is open, on the same site.
async function readPageImage(url: string): Promise<File> {
  const blob = await (await fetch(url)).blob();
  if (!blob.type.startsWith('image/')) throw new Error('Not an image');
  const ext = blob.type.split('/')[1]?.split('+')[0] || 'png';
  return new File([blob], `image.${ext}`, { type: blob.type });
}

function imageFiles(list: FileList | null | undefined): File[] {
  return Array.from(list || []).filter((f) => f.type.startsWith('image/'));
}

/** The language VS Code (and editors built on it) put on copied code. */
function vscodeLanguage(data: DataTransfer): string | undefined {
  try {
    const mode = JSON.parse(data.getData('vscode-editor-data') || '{}').mode;
    return typeof mode === 'string' && mode ? mode : undefined;
  } catch {
    return undefined;
  }
}

// Pasted Markdown keeps this article's own images (their refs resolved) and
// images this browser holds (inline data: images then go to the image store,
// blob: images are read in); web and other articles' images are left out.
function keepLocalImages(doc: JSONContent): {
  dropped: number;
  blobs: string[];
} {
  let dropped = 0;
  const blobs: string[] = [];
  const walk = (node: JSONContent) => {
    if (!node.content) return;
    node.content = node.content.filter((child) => {
      if (child.type !== 'image') {
        walk(child);
        return true;
      }
      const src = String(child.attrs?.src || '');
      const ref = String(child.attrs?.ref || '');
      const local =
        (src.startsWith('data:image/') && src !== BLANK_IMAGE) ||
        src.startsWith('blob:');
      if (local && ref && ref !== src) return true;
      if (src.startsWith('blob:')) {
        blobs.push(src);
        return true;
      }
      if (local) {
        child.attrs = { ...child.attrs, ref: null };
        return true;
      }
      dropped++;
      return false;
    });
  };
  walk(doc);
  return { dropped, blobs };
}

const ArticleEditor = forwardRef<ArticleEditorHandle, ArticleEditorProps>(
  function ArticleEditor(props, ref) {
    const propsRef = useRef(props);
    propsRef.current = props;

    const editorRef = useRef<Editor | null>(null);
    const timerRef = useRef<number | undefined>(undefined);
    const pendingRef = useRef(false);
    const dirtyRef = useRef(false);
    const sourceRef = useRef<string | null>(null);
    const fixingRef = useRef(new Set<string>());
    // blob: images that came with a paste (kept, so a redo reads them again).
    const pastedBlobsRef = useRef(new Set<string>());

    const [sourceMode, setSourceMode] = useState(false);
    const [sourceText, setSourceText] = useState('');
    const [link, setLink] = useState<{ open: boolean; href: string }>({
      open: false,
      href: '',
    });
    const [blockEdit, setBlockEdit] = useState<{
      pos: number;
      raw: string;
    } | null>(null);
    // Images a paste left out (remote or file:// pictures). A new key
    // restarts the notice, so a second paste gets its full time.
    const [dropped, setDropped] = useState({ count: 0, key: 0, open: false });
    const droppedRef = useRef(0);
    const showDropped = useCallback((count: number, add = false) => {
      if (count <= 0) return;
      setDropped((d) => ({
        count: count + (add && d.open ? d.count : 0),
        key: d.key + 1,
        open: true,
      }));
    }, []);
    const closeDropped = useCallback(
      () => setDropped((d) => ({ ...d, open: false })),
      []
    );
    // Images being compressed before they go in (shown keeps the last count
    // while the status closes).
    const [adding, setAdding] = useState({ count: 0, shown: 1 });
    const countAdding = useCallback(
      (n: number) =>
        setAdding((a) => {
          const count = a.count + n;
          return { count, shown: count > 0 ? count : a.shown };
        }),
      []
    );

    const resolve = useCallback(
      (r: string) => propsRef.current.resolveImage(r),
      []
    );

    // ---- Markdown out -----------------------------------------------------
    const currentMarkdown = useCallback((): string => {
      if (sourceRef.current !== null) return sourceRef.current;
      const editor = editorRef.current;
      if (!editor || editor.isDestroyed) return '';
      // Untouched articles are saved exactly as they were loaded.
      if (!dirtyRef.current) return propsRef.current.initialMarkdown;
      return toSubwireMarkdown(editor);
    }, []);

    const flush = useCallback((): string => {
      window.clearTimeout(timerRef.current);
      const md = currentMarkdown();
      if (pendingRef.current) {
        pendingRef.current = false;
        propsRef.current.onChange(md);
      }
      return md;
    }, [currentMarkdown]);

    const scheduleChange = useCallback(() => {
      if (!pendingRef.current) propsRef.current.onEdit?.();
      pendingRef.current = true;
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(flush, CHANGE_DELAY);
    }, [flush]);

    // ---- images -----------------------------------------------------------
    // All the images go in with one change, so one undo takes them out.
    // While they are compressed, the place they go to follows the edits made
    // meanwhile, so text typed after a paste comes after its images.
    const insertFiles = useCallback(
      async (files: File[], at?: number, alt?: string) => {
        const editor = editorRef.current;
        if (!editor || editor.isDestroyed || !files.length) return;
        let pos = Math.min(
          at ?? editor.state.selection.from,
          editor.state.doc.content.size
        );
        let touched = false;
        const follow = (event: {
          transaction: Transaction;
          appendedTransactions: Transaction[];
        }) => {
          for (const tr of [event.transaction, ...event.appendedTransactions]) {
            pos = tr.mapping.map(pos, -1);
            if (tr.docChanged || tr.selectionSet) touched = true;
          }
        };
        editor.on('transaction', follow);
        countAdding(files.length);
        const nodes: JSONContent[] = [];
        try {
          for (const file of files) {
            try {
              const added = await propsRef.current.imageStore.add(file);
              nodes.push({
                type: 'image',
                attrs: {
                  src: added.url,
                  ref: added.ref,
                  alt: alt || added.name,
                },
              });
            } catch (error) {
              console.error('Error adding image:', error);
              showError(`Could not add ${file.name || 'the image'}`);
            }
          }
        } finally {
          editor.off('transaction', follow);
          countAdding(-files.length);
        }
        if (editor.isDestroyed || !nodes.length) return;
        if (!touched && typeof at !== 'number') {
          // Nothing changed meanwhile: replace the selection, as a paste does.
          editor.chain().focus().insertContent(nodes).run();
        } else {
          // Leave the writer's cursor where it is if they went on editing.
          editor
            .chain()
            .insertContentAt(pos, nodes, { updateSelection: !touched })
            .run();
        }
      },
      [countAdding]
    );

    // Gives every image with this src and no ref the attrs, or removes it
    // (attrs null). Not an undo step: undo takes out the paste itself.
    const replaceImages = useCallback(
      (src: string, attrs: { src: string; ref: string } | null): number => {
        const current = editorRef.current;
        if (!current || current.isDestroyed) return 0;
        const tr = current.state.tr;
        let count = 0;
        current.state.doc.descendants((node, pos) => {
          if (
            node.type.name !== 'image' ||
            node.attrs.ref ||
            node.attrs.src !== src
          )
            return;
          count++;
          const at = tr.mapping.map(pos);
          if (attrs)
            tr.setNodeMarkup(at, undefined, { ...node.attrs, ...attrs });
          else tr.delete(at, at + node.nodeSize);
        });
        if (tr.docChanged) {
          tr.setMeta('addToHistory', false);
          current.view.dispatch(tr);
        }
        return count;
      },
      []
    );

    // Images pasted as HTML arrive as data: URLs, or as blob: URLs of another
    // SubWire page; move them into the store so they publish like any other
    // inserted image. A blob: image that can't be read is left out.
    const fixDataImages = useCallback(
      (editor: Editor) => {
        const found = new Set<string>();
        editor.state.doc.descendants((node) => {
          const src = node.attrs?.src;
          if (
            node.type.name === 'image' &&
            !node.attrs.ref &&
            typeof src === 'string' &&
            (src.startsWith('data:') || pastedBlobsRef.current.has(src)) &&
            !fixingRef.current.has(src)
          ) {
            found.add(src);
          }
        });
        found.forEach((src) => {
          const fromPage = !src.startsWith('data:');
          fixingRef.current.add(src);
          (fromPage ? readPageImage(src) : Promise.resolve(dataUrlToFile(src)))
            .then(async (file) => {
              // A data: URL that isn't an image stays as it is.
              if (!file) return;
              const added = await propsRef.current.imageStore.add(file);
              replaceImages(src, { src: added.url, ref: added.ref });
            })
            .catch((error) => {
              if (!fromPage) {
                console.error('Error adding image:', error);
                return;
              }
              // The page is closed, or the picture is another site's. Counted
              // in the paste's own notice if that is still to come.
              const gone = replaceImages(src, null);
              if (droppedRef.current) droppedRef.current += gone;
              else showDropped(gone, true);
            })
            .finally(() => fixingRef.current.delete(src));
        });
      },
      [replaceImages, showDropped]
    );

    // ---- links, source view and shortcuts ---------------------------------
    const openLink = useCallback(() => {
      const editor = editorRef.current;
      if (!editor || sourceRef.current !== null) return;
      if (editor.isActive('codeBlock')) return;
      setLink({ open: true, href: editor.getAttributes('link').href || '' });
    }, []);

    const toggleSource = useCallback(() => {
      const editor = editorRef.current;
      if (!editor) return;
      if (sourceRef.current === null) {
        const md = flush();
        sourceRef.current = md;
        setSourceText(md);
        setSourceMode(true);
      } else {
        const text = sourceRef.current;
        sourceRef.current = null;
        setSourceMode(false);
        dirtyRef.current = true;
        editor.commands.setContent(
          parseSubwireMarkdown(editor, text, resolve),
          {
            emitUpdate: true,
          }
        );
        // Focus once the editor is shown again.
        window.setTimeout(() => {
          if (!editor.isDestroyed) editor.view.focus();
        });
      }
    }, [flush, resolve]);

    const saveShortcut = useCallback(() => {
      flush();
      propsRef.current.onSaveShortcut?.();
    }, [flush]);

    const extensions = useMemo(
      () =>
        createSubwireExtensions({
          placeholder: propsRef.current.placeholder || 'Tell your story...',
          onLinkShortcut: () => openLink(),
          onSaveShortcut: () => saveShortcut(),
          onToggleSource: () => toggleSource(),
          onEditMarkdownBlock: (pos, raw) => setBlockEdit({ pos, raw }),
        }),
      [openLink, saveShortcut, toggleSource]
    );

    const editor = useEditor({
      extensions,
      immediatelyRender: true,
      shouldRerenderOnTransaction: false,
      onCreate: ({ editor: created }) => {
        const json = parseSubwireMarkdown(
          created,
          propsRef.current.initialMarkdown,
          resolve
        );
        // Loading the article is not an undo step.
        created
          .chain()
          .setMeta('addToHistory', false)
          .setContent(json, { emitUpdate: false })
          .run();
      },
      onUpdate: ({ editor: updated }) => {
        dirtyRef.current = true;
        scheduleChange();
        fixDataImages(updated);
      },
      editorProps: {
        attributes: { 'aria-label': 'Article body', spellcheck: 'true' },
        // Also runs for HTML dropped from another page.
        transformPastedHTML: (html: string) => {
          const cleaned = cleanPastedHtml(html, {
            // Remote images of the article show as BLANK_IMAGE.
            isOwnImage: (r, src) =>
              resolve(r) === src ||
              (src === BLANK_IMAGE && /^https?:\/\//i.test(r)),
          });
          // ProseMirror parses before asking handlePaste/handleDrop; they
          // clear this when they insert the files themselves.
          droppedRef.current = cleaned.droppedImages;
          cleaned.blobImages.forEach((b) => pastedBlobsRef.current.add(b));
          if (cleaned.droppedImages) {
            window.setTimeout(() => {
              showDropped(droppedRef.current);
              droppedRef.current = 0;
            });
          }
          return cleaned.html;
        },
        handlePaste: (view: EditorView, event: ClipboardEvent) => {
          const data = event.clipboardData;
          const current = editorRef.current;
          if (!data || !current) return false;
          const html = data.getData('text/html');
          const pasted = describePastedHtml(html);
          // An image file wins unless the HTML holds text: Word and Excel
          // add a picture of the copied text, which is not what was meant.
          const files = imageFiles(data.files);
          if (files.length && !pasted.hasText) {
            event.preventDefault();
            droppedRef.current = 0;
            const alt =
              files.length === 1 && pasted.images.length === 1
                ? pasted.images[0].alt
                : undefined;
            void insertFiles(files, undefined, alt);
            return true;
          }
          // Code copied from VS Code names its language, and the code block
          // extension makes a code block of it; a Markdown file's text is
          // read as Markdown.
          const language = vscodeLanguage(data);
          if (language && language !== 'markdown') return false;
          // Markdown as plain text, or from a code editor (VS Code copies
          // HTML of coloured spans).
          const text = data.getData('text/plain');
          if (
            !current.isActive('codeBlock') &&
            (language === 'markdown' ||
              (pasted.plainMarkup && looksLikeMarkdown(text)))
          ) {
            event.preventDefault();
            droppedRef.current = 0;
            const json = parseSubwireMarkdown(current, text, resolve);
            const kept = keepLocalImages(json);
            kept.blobs.forEach((b) => pastedBlobsRef.current.add(b));
            current
              .chain()
              .insertContent(json.content || [])
              .run();
            showDropped(kept.dropped);
            view.focus();
            return true;
          }
          return false;
        },
        handleDrop: (
          view: EditorView,
          event: DragEvent,
          _slice: unknown,
          moved: boolean
        ) => {
          if (moved) return false;
          const data = event.dataTransfer;
          const files = imageFiles(data?.files);
          if (!files.length) return false;
          // As with paste: dragged text (Word, Excel) wins over its picture.
          const dragged = describePastedHtml(data?.getData('text/html') || '');
          if (dragged.hasText) return false;
          event.preventDefault();
          droppedRef.current = 0;
          const at = view.posAtCoords({
            left: event.clientX,
            top: event.clientY,
          });
          const alt =
            files.length === 1 && dragged.images.length === 1
              ? dragged.images[0].alt
              : undefined;
          void insertFiles(files, at?.pos, alt);
          return true;
        },
      },
    });
    editorRef.current = editor;

    useEffect(
      () => () => {
        // Hand over the last change before the editor goes away.
        if (pendingRef.current) flush();
        window.clearTimeout(timerRef.current);
      },
      [flush]
    );

    useImperativeHandle(
      ref,
      () => ({
        getMarkdown: flush,
        isEmpty: () => currentMarkdown().trim() === '',
        focus: () => {
          const editor = editorRef.current;
          if (!editor || editor.isDestroyed) return;
          // commands.focus() waits a frame; focus the view now so keys typed
          // straight after (Enter from the subtitle, then text) land here
          editor.view.focus();
          editor.commands.focus();
        },
      }),
      [flush, currentMarkdown]
    );

    // ---- state for the footer and the image popper ------------------------
    const state = useEditorState({
      editor,
      selector: ({ editor: e }) => {
        const selection = e.state.selection;
        const image =
          selection instanceof NodeSelection &&
          selection.node.type.name === 'image'
            ? {
                pos: selection.from,
                alt: String(selection.node.attrs.alt || ''),
              }
            : null;
        const counter = e.storage.characterCount;
        const words: number = counter?.words() ?? 0;
        const characters: number = counter?.characters() ?? 0;
        return { words, characters, image };
      },
    });
    const words = state?.words ?? 0;
    const characters = state?.characters ?? 0;
    const minutes = Math.max(1, Math.round(words / 230));
    const image = sourceMode ? null : (state?.image ?? null);

    useEffect(() => {
      propsRef.current.onStats?.({ words, characters, minutes });
    }, [words, characters, minutes]);

    useEffect(() => {
      if (!sourceMode) return;
      const onKey = (e: KeyboardEvent) => {
        const mod = e.metaKey || e.ctrlKey;
        if (mod && e.shiftKey && e.key.toLowerCase() === 'm') {
          e.preventDefault();
          toggleSource();
        } else if (mod && !e.shiftKey && e.key.toLowerCase() === 's') {
          e.preventDefault();
          saveShortcut();
        }
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, [sourceMode, toggleSource, saveShortcut]);

    const setImageAlt = (pos: number, alt: string) => {
      const tr = editor.state.tr.setNodeAttribute(pos, 'alt', alt);
      editor.view.dispatch(tr);
    };

    const imageAnchor =
      image && !editor.isDestroyed
        ? (editor.view.nodeDOM(image.pos) as HTMLElement | null)
        : null;

    // After a dialog closes, so the key that closed it stays out of the text.
    const focusSoon = () =>
      window.setTimeout(() => {
        if (!editor.isDestroyed) editor.view.focus();
      });

    const applyLink = (href: string) => {
      setLink({ open: false, href: '' });
      const chain = editor.chain();
      if (editor.isActive('link')) {
        chain.extendMarkRange('link').setLink({ href }).run();
      } else if (editor.state.selection.empty) {
        chain
          .insertContent({
            type: 'text',
            text: href,
            marks: [{ type: 'link', attrs: { href } }],
          })
          .unsetMark('link')
          .run();
      } else {
        chain.setLink({ href }).run();
      }
      focusSoon();
    };

    const removeLink = () => {
      setLink({ open: false, href: '' });
      editor.chain().extendMarkRange('link').unsetLink().run();
      focusSoon();
    };

    const saveBlock = (raw: string) => {
      if (!blockEdit) return;
      const node = editor.state.doc.nodeAt(blockEdit.pos);
      setBlockEdit(null);
      if (!node || node.type.name !== 'markdownBlock') return;
      const tr = raw.trim()
        ? editor.state.tr.setNodeAttribute(blockEdit.pos, 'raw', raw)
        : editor.state.tr.delete(blockEdit.pos, blockEdit.pos + node.nodeSize);
      editor.view.dispatch(tr);
    };

    const imageBytes = props.imageStore.totalBytes();
    const footer = [
      `${words.toLocaleString()} ${words === 1 ? 'word' : 'words'}`,
      `${minutes} min read`,
      imageBytes > 0 ? `images ${formatBytes(imageBytes)}` : '',
    ].filter(Boolean);

    return (
      <Box sx={{ pb: { xs: 9, sm: 11 } }}>
        <Box
          sx={(theme) => ({
            ...editorContentStyles(theme),
            display: sourceMode ? 'none' : 'block',
          })}
        >
          <EditorContent editor={editor} />
        </Box>

        {sourceMode && (
          <TextField
            fullWidth
            multiline
            minRows={16}
            autoFocus
            value={sourceText}
            onChange={(e) => {
              sourceRef.current = e.target.value;
              setSourceText(e.target.value);
              scheduleChange();
            }}
            inputProps={{
              'aria-label': 'Article body as Markdown',
              spellCheck: false,
            }}
            helperText="You are editing the Markdown source. Press MD again to go back."
            sx={{
              '& textarea': {
                fontFamily:
                  'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                fontSize: { xs: '1rem', sm: '0.95rem' },
                lineHeight: 1.6,
              },
            }}
          />
        )}

        <Typography
          variant="caption"
          color="text.secondary"
          component="div"
          aria-live="polite"
          sx={{ mt: 2, textAlign: 'right' }}
        >
          {footer.join(' · ')}
        </Typography>

        <EditorToolbar
          editor={editor}
          sourceMode={sourceMode}
          onLink={openLink}
          onImages={(files) => void insertFiles(files)}
          onToggleSource={toggleSource}
        />

        <Popper
          open={!!image && !!imageAnchor}
          anchorEl={imageAnchor}
          placement="bottom-start"
          sx={{ zIndex: 1100 }}
        >
          <ClickAwayListener
            onClickAway={(e) => {
              const target = e.target as globalThis.Node;
              if (image && !editor.view.dom.contains(target)) {
                editor.commands.setTextSelection(image.pos + 1);
              }
            }}
          >
            <Paper
              elevation={6}
              sx={{
                mt: 1,
                p: 1,
                display: 'flex',
                gap: 1,
                alignItems: 'center',
                borderRadius: 2,
              }}
            >
              <TextField
                size="small"
                label="Alt text"
                placeholder="Describe the image"
                value={image?.alt ?? ''}
                onChange={(e) =>
                  image && setImageAlt(image.pos, e.target.value)
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'Escape') {
                    e.preventDefault();
                    editor.view.focus();
                  }
                }}
                sx={{ width: { xs: 200, sm: 260 } }}
              />
              <Tooltip title="Remove image">
                <IconButton
                  aria-label="Remove image"
                  onClick={() => editor.chain().focus().deleteSelection().run()}
                >
                  <DeleteOutline />
                </IconButton>
              </Tooltip>
            </Paper>
          </ClickAwayListener>
        </Popper>

        <Snackbar
          key={dropped.key}
          open={dropped.open}
          autoHideDuration={12000}
          onClose={(_e, reason) => {
            if (reason !== 'clickaway') closeDropped();
          }}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
          sx={{ bottom: { xs: 88, sm: 96 } }}
        >
          <Alert
            severity="info"
            variant="filled"
            onClose={closeDropped}
            sx={{ maxWidth: 560 }}
          >
            {droppedImagesNotice(dropped.count)}
          </Alert>
        </Snackbar>

        <Snackbar
          open={adding.count > 0 && !dropped.open}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
          sx={{ bottom: { xs: 88, sm: 96 } }}
          slotProps={{ content: { role: 'status' } }}
          message={
            <Box
              component="span"
              sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}
            >
              <CircularProgress size={16} color="inherit" />
              {adding.shown === 1
                ? 'Adding the image…'
                : `Adding ${adding.shown} images…`}
            </Box>
          }
        />

        <LinkDialog
          open={link.open}
          initialUrl={link.href}
          onClose={() => {
            setLink({ open: false, href: '' });
            focusSoon();
          }}
          onSubmit={applyLink}
          onRemove={removeLink}
        />

        <MarkdownBlockDialog
          raw={blockEdit?.raw ?? null}
          onClose={() => setBlockEdit(null)}
          onSave={saveBlock}
        />
      </Box>
    );
  }
);

function MarkdownBlockDialog({
  raw,
  onClose,
  onSave,
}: {
  raw: string | null;
  onClose: () => void;
  onSave: (raw: string) => void;
}) {
  const [value, setValue] = useState('');
  useEffect(() => {
    if (raw !== null) setValue(raw);
  }, [raw]);
  return (
    <Dialog open={raw !== null} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>Edit Markdown block</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          This part of the article (a table or HTML) is kept exactly as written.
          Leave it empty to remove it.
        </Typography>
        <TextField
          fullWidth
          multiline
          minRows={6}
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          inputProps={{ spellCheck: false }}
          sx={{
            '& textarea': {
              fontFamily:
                'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
              fontSize: '0.9rem',
            },
          }}
        />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={() => onSave(value)}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default ArticleEditor;
