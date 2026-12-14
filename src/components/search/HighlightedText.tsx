import { Fragment, useMemo } from 'react';
import { Box } from '@mui/material';
import { matchRanges } from '../../utils/searchText';

interface HighlightedTextProps {
  text: string;
  tokens: string[];
}

/** Text with the matched parts of the query in bold primary colour. */
export function HighlightedText({ text, tokens }: HighlightedTextProps) {
  const ranges = useMemo(() => matchRanges(text, tokens), [text, tokens]);
  if (ranges.length === 0) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let pos = 0;
  ranges.forEach(([start, end], i) => {
    if (start > pos) {
      parts.push(<Fragment key={`t${i}`}>{text.slice(pos, start)}</Fragment>);
    }
    parts.push(
      <Box
        key={`m${i}`}
        component="mark"
        sx={{ bgcolor: 'transparent', color: 'primary.main', fontWeight: 700 }}
      >
        {text.slice(start, end)}
      </Box>
    );
    pos = end;
  });
  if (pos < text.length)
    parts.push(<Fragment key="end">{text.slice(pos)}</Fragment>);
  return <>{parts}</>;
}
