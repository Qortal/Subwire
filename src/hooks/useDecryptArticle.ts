import { useState, useEffect } from 'react';

declare const qortalRequest: (params: any) => Promise<any>;

interface ArticleData {
  title?: string;
  subtitle?: string;
  content?: string;
  coverImage?: any;
  images?: any[];
  media?: any[];
  tags?: string[];
  groupId?: number;
  encryptedContent?: string;
  [key: string]: any;
}

interface DecryptedArticleContent {
  content?: string;
  images?: any[];
  media?: any[];
  tags?: string[];
  title?: string;
  subtitle?: string;
  coverImage?: any;
}

interface UseDecryptArticleResult {
  decryptedContent: DecryptedArticleContent | null;
  isDecrypting: boolean;
  decryptionFailed: boolean;
  decryptionError: string | null;
}

/**
 * Hook to decrypt encrypted article content
 * Follows the same pattern as example-app's Post decryption
 */
export function useDecryptArticle(
  article: ArticleData | null
): UseDecryptArticleResult {
  // Check if this is an encrypted article
  const isEncryptedArticle = !!(article?.encryptedContent && article?.groupId);

  const [decryptedContent, setDecryptedContent] =
    useState<DecryptedArticleContent | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(isEncryptedArticle);

  const [decryptionFailed, setDecryptionFailed] = useState(false);
  const [decryptionError, setDecryptionError] = useState<string | null>(null);

  useEffect(() => {
    // Ignore the result if the article changed while decrypting
    let cancelled = false;

    const attemptDecryption = async () => {
      // Reset state when article changes
      setDecryptedContent(null);
      setDecryptionFailed(false);
      setDecryptionError(null);

      // Check if this is an encrypted article
      if (!article?.encryptedContent || !article?.groupId) {
        setIsDecrypting(false);
        return;
      }

      setIsDecrypting(true);
      try {
        // Decrypt the content using Qortal Core's decryption action
        const decrypted = await qortalRequest({
          action: 'DECRYPT_QORTAL_GROUP_DATA',
          groupId: article.groupId,
          base64: article.encryptedContent,
        });
        if (cancelled) return;

        // Parse the decrypted content
        // The decrypted content is base64 encoded JSON

        const jsonString = decodeURIComponent(escape(atob(decrypted)));
        const parsedContent = JSON.parse(jsonString);

        setDecryptedContent(parsedContent);
        setDecryptionFailed(false);
      } catch (error: any) {
        if (cancelled) return;
        console.error('Failed to decrypt article content:', error);
        setDecryptionFailed(true);

        // Set user-friendly error message
        if (
          error?.message?.includes('No group key found') ||
          error?.message?.includes('not a member')
        ) {
          setDecryptionError(
            'You are not a member of this subscription group.'
          );
        } else {
          setDecryptionError(
            'Failed to decrypt content. You may not have access to this group.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsDecrypting(false);
        }
      }
    };

    attemptDecryption();

    return () => {
      cancelled = true;
    };
  }, [article?.encryptedContent, article?.groupId]);

  return {
    decryptedContent,
    isDecrypting,
    decryptionFailed,
    decryptionError,
  };
}
