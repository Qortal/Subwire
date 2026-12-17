import {
  Avatar,
  List,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
  Paper,
} from '@mui/material';

interface MentionSuggestionsProps {
  suggestions: string[];
  active: number;
  onPick: (name: string) => void;
  /** Float over what follows (comment box), or take its own room (dialog). */
  floating?: boolean;
}

/** The names offered after `@`, picked with a click or the keys. */
export function MentionSuggestions({
  suggestions,
  active,
  onPick,
  floating = true,
}: MentionSuggestionsProps) {
  if (!suggestions.length) return null;
  return (
    <Paper
      elevation={floating ? 6 : 2}
      sx={{
        ...(floating
          ? { position: 'absolute', left: 0, right: 0, zIndex: 10 }
          : { mb: 1.5 }),
        mt: 0.5,
        maxWidth: 360,
      }}
    >
      <List dense disablePadding aria-label="Names to mention">
        {suggestions.map((name, i) => (
          <ListItemButton
            key={name}
            selected={i === active}
            onMouseDown={(e) => {
              // Keeps focus (and the caret) in the text box.
              e.preventDefault();
              onPick(name);
            }}
          >
            <ListItemAvatar sx={{ minWidth: 36 }}>
              <Avatar
                src={`/arbitrary/THUMBNAIL/${encodeURIComponent(name)}/qortal_avatar?async=true`}
                sx={{ width: 24, height: 24, fontSize: 12 }}
              >
                {name.charAt(0).toUpperCase()}
              </Avatar>
            </ListItemAvatar>
            <ListItemText primary={name} />
          </ListItemButton>
        ))}
      </List>
    </Paper>
  );
}
