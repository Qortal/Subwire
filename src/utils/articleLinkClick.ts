import type { MouseEvent } from 'react';
import { showSuccess } from 'qapp-core';
import { copyToClipboard } from './clipboard';

/**
 * Click handler for rendered article HTML in the Write and Edit previews.
 * It works like the reader's: qortal:// links (data-qortal-href) open in Hub
 * or join the group, and web links are copied instead of leaving the app.
 */
export function handleArticleLinkClick(e: MouseEvent<HTMLElement>): void {
  const link = (e.target as HTMLElement).closest('a');
  if (!link) return;

  const qortalHref = link.getAttribute('data-qortal-href');
  if (qortalHref) {
    e.preventDefault();

    // qortal://use-group/action-join/groupid-NNN
    if (qortalHref.startsWith('qortal://use-')) {
      const [, actionPart, idPart] = qortalHref
        .replace(/^qortal:\/\//, '')
        .split('/');
      const action = actionPart?.split('-')[1];
      const groupId = idPart ? parseInt(idPart.split('-')[1], 10) : NaN;
      if (action === 'join' && !isNaN(groupId)) {
        qortalRequest({ action: 'JOIN_GROUP', groupId }).catch(console.error);
        return;
      }
    }

    qortalRequest({ action: 'OPEN_NEW_TAB', qortalLink: qortalHref }).catch(
      console.error
    );
    return;
  }

  const href = link.getAttribute('href');
  if (href && (href.startsWith('http://') || href.startsWith('https://'))) {
    e.preventDefault();
    copyToClipboard(href)
      .then(() => showSuccess('Link copied to clipboard!'))
      .catch(console.error);
  }
}
