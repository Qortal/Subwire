import { useEffect, useRef } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  groupOwnerPrimaryNamesAtom,
  groupArticleSearchPrefixesAtom,
  groupEpisodeSearchPrefixesAtom,
  isLoadingGroupOwnerNamesAtom,
  memberGroupsAtom,
} from '../state/global/profile';
import { notificationPermissionAtom } from '../state/global/system';
import {
  GROUP_PRIVATE_ARTICLE,
  GROUP_PRIVATE_EPISODE,
} from '../utils/articleLabels';
import { alertLinkAppName } from '../utils/appLinks';
import { SERVICE_DOCUMENT } from '../constants/qdn';

declare const qortalRequest: (params: any) => Promise<any>;

type NotificationMessage = Record<string, string>;

const SUBSCRIPTION_ARTICLE_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: 'You have a new subscription article',
  de: 'Du hast einen neuen Abo-Artikel',
  ar: 'لديك مقالة اشتراك جديدة',
  fi: 'Sinulla on uusi tilausartikkeli',
  it: 'Hai un nuovo articolo in abbonamento',
  et: 'Sul on uus tellimusartikkel',
  ru: 'У вас новая статья по подписке',
  fr: 'Vous avez un nouvel article d’abonnement',
  pt: 'Tens um novo artigo de subscrição',
  es: 'Tienes un nuevo artículo de suscripción',
  ja: '新しい購読記事があります',
  zh: '你有一篇新的订阅文章',
};

const SUBSCRIPTION_EPISODE_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: 'You have a new subscription episode',
  de: 'Du hast eine neue Abo-Folge',
  ar: 'لديك حلقة اشتراك جديدة',
  fi: 'Sinulla on uusi tilausjakso',
  it: 'Hai un nuovo episodio in abbonamento',
  et: 'Sul on uus tellimusosa',
  ru: 'У вас новый выпуск по подписке',
  fr: 'Vous avez un nouvel épisode d’abonnement',
  pt: 'Tens um novo episódio de subscrição',
  es: 'Tienes un nuevo episodio de suscripción',
  ja: '新しい購読エピソードがあります',
  zh: '你有一集新的订阅内容',
};

// Keep the current array when the new one holds the same prefixes, so pages
// using it don't re-render or reload their lists for nothing.
const keepIfSame =
  (next: string[]) =>
  (prev: string[] | null): string[] =>
    prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next;

/**
 * Global hook: builds subscription search prefixes into atoms and, when
 * notification permission is granted, registers NOTIFICATION_ADD for
 * subscription content. Run once in Layout.
 */
export function useSubscriptionNotificationRegistration() {
  const { identifierOperations } = useGlobal();
  const notificationPermission = useAtomValue(notificationPermissionAtom);
  const memberGroups = useAtomValue(memberGroupsAtom);
  const primaryNamesGroup = useAtomValue(groupOwnerPrimaryNamesAtom);
  const isLoadingGroupOwnerNames = useAtomValue(isLoadingGroupOwnerNamesAtom);
  const groupArticleSearchPrefixes = useAtomValue(
    groupArticleSearchPrefixesAtom
  );
  const groupEpisodeSearchPrefixes = useAtomValue(
    groupEpisodeSearchPrefixesAtom
  );
  const setGroupArticleSearchPrefixes = useSetAtom(
    groupArticleSearchPrefixesAtom
  );
  const setGroupEpisodeSearchPrefixes = useSetAtom(
    groupEpisodeSearchPrefixesAtom
  );

  // The member group ids as a string, so the effect below re-runs when the
  // groups really change, not when a new Map holds the same ids
  const memberGroupIdsKey = memberGroups
    ? JSON.stringify(Array.from(memberGroups.keys()))
    : null;
  // The member group ids the stored prefixes were built for
  const prefixesGroupIdsKeyRef = useRef<string | null>(null);

  // Build group subscription prefixes and store in global atoms
  useEffect(() => {
    if (
      isLoadingGroupOwnerNames ||
      !identifierOperations ||
      memberGroupIdsKey === null
    ) {
      return;
    }

    const groupIds: number[] = JSON.parse(memberGroupIdsKey);

    if (groupIds.length === 0) {
      prefixesGroupIdsKeyRef.current = memberGroupIdsKey;
      setGroupArticleSearchPrefixes(keepIfSame([]));
      setGroupEpisodeSearchPrefixes(keepIfSame([]));
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        // Build both lists before storing either, so the two never hold
        // prefixes for different groups
        const [groupArticlePrefixes, groupEpisodePrefixes] = await Promise.all(
          [GROUP_PRIVATE_ARTICLE, GROUP_PRIVATE_EPISODE].map((label) =>
            Promise.all(
              groupIds.map((groupId) =>
                identifierOperations.buildSearchPrefix(
                  groupId.toString(),
                  '',
                  label
                )
              )
            )
          )
        );
        if (cancelled) return;
        prefixesGroupIdsKeyRef.current = memberGroupIdsKey;
        setGroupArticleSearchPrefixes(keepIfSame(groupArticlePrefixes));
        setGroupEpisodeSearchPrefixes(keepIfSame(groupEpisodePrefixes));
      } catch (err) {
        console.error('Failed to build subscription prefixes:', err);
        if (!cancelled) {
          prefixesGroupIdsKeyRef.current = null;
          setGroupArticleSearchPrefixes([]);
          setGroupEpisodeSearchPrefixes([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    identifierOperations,
    isLoadingGroupOwnerNames,
    memberGroupIdsKey,
    setGroupArticleSearchPrefixes,
    setGroupEpisodeSearchPrefixes,
  ]);

  // Track previous values for notification registration
  const prevNotificationValuesRef = useRef<string>('');
  
  // When permission is granted, register subscription notifications (global NOTIFICATION_ADD)
  useEffect(() => {
    if (!notificationPermission) {
      // Turned off (Settings removes the alerts): register again when back on
      prevNotificationValuesRef.current = '';
      return;
    }
    if (
      !memberGroups?.size ||
      !primaryNamesGroup?.length ||
      !groupArticleSearchPrefixes?.length ||
      !groupEpisodeSearchPrefixes?.length
    ) {
      return;
    }
    // Wait until the prefixes belong to the current groups, so new group ids
    // are never paired with the previous groups' prefixes
    if (
      prefixesGroupIdsKeyRef.current !== memberGroupIdsKey ||
      groupArticleSearchPrefixes.length !== memberGroups.size ||
      groupEpisodeSearchPrefixes.length !== memberGroups.size
    ) {
      return;
    }
    
    // Compare the actual groups, owner names and prefixes, so switching
    // account or group re-registers even when the counts stay the same
    const currentValues = JSON.stringify({
      groupIds: Array.from(memberGroups.keys()),
      primaryNamesGroup,
      groupArticleSearchPrefixes,
      groupEpisodeSearchPrefixes,
    });
    
    // Only register if values actually changed
    if (currentValues === prevNotificationValuesRef.current) {
      return;
    }
    
    prevNotificationValuesRef.current = currentValues;
    
    const groupIds = Array.from(memberGroups.keys());
    const appName = alertLinkAppName();
    const baseFilters = {
      service: SERVICE_DOCUMENT,
      excludeBlocked: true,
      mode: 'ALL' as const,
    };
    const notifications: Array<{
      notificationId: string;
      link: string;
      image: string;
      message: NotificationMessage;
      filters: {
        service: string;
        identifier: string;
        names: string[];
        excludeBlocked: boolean;
        mode: string;
      };
    }> = [];

    groupArticleSearchPrefixes.forEach((prefix, index) => {
      const groupId = groupIds[index];
      notifications.push({
        notificationId: `subwire-subscription-articles-${groupId}`,
        link: `qortal://app/${appName}/publication/{name}/{identifier}`,
        image: '/arbitrary/THUMBNAIL/Subwire/qortal_avatar?async=true',
        message: SUBSCRIPTION_ARTICLE_NOTIFICATION_MESSAGE,
        filters: {
          ...baseFilters,
          identifier: prefix,
          names: primaryNamesGroup,
        },
      });
    });
    groupEpisodeSearchPrefixes.forEach((prefix, index) => {
      const groupId = groupIds[index];
      notifications.push({
        notificationId: `subwire-subscription-episodes-${groupId}`,
        link: `qortal://app/${appName}/publication/{name}/{identifier}`,
        image: '/arbitrary/THUMBNAIL/Subwire/qortal_avatar?async=true',
        message: SUBSCRIPTION_EPISODE_NOTIFICATION_MESSAGE,
        filters: {
          ...baseFilters,
          identifier: prefix,
          names: primaryNamesGroup,
        },
      });
    });
    qortalRequest({
      action: 'NOTIFICATION_REMOVE',
    })
      .then(() => {
        qortalRequest({
          action: 'NOTIFICATION_ADD',
          notifications,
        }).catch((err) => {
          console.error('Failed to add subscription notifications:', err);
        });
      })
      .catch((err) => {
        console.error('Failed to add subscription notifications:', err);
      });
  }, [
    notificationPermission,
    memberGroups,
    memberGroupIdsKey,
    primaryNamesGroup,
    groupArticleSearchPrefixes,
    groupEpisodeSearchPrefixes,
  ]);
}
