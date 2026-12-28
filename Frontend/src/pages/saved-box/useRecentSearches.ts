import { useCallback, useEffect, useState } from 'react';

import {
  getRecentSearches,
  setRecentSearches as persistRecentSearches,
} from '../../lib/searchHistoryStorage';

const MAX_RECENT_SEARCHES = 10;

/** 기기에 저장해 둔 최근 검색어를 불러오고, 새 검색어를 맨 앞에 더해 다시 저장합니다. */
export function useRecentSearches() {
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  // 다 불러온 뒤에만 저장합니다. 먼저 저장하면 기기에 있던 검색어가 지워집니다.
  const [isRecentSearchesHydrated, setIsRecentSearchesHydrated] =
    useState(false);

  useEffect(() => {
    let isMounted = true;

    getRecentSearches()
      .then(savedSearches => {
        if (!isMounted) {
          return;
        }

        setRecentSearches(savedSearches.slice(0, MAX_RECENT_SEARCHES));
        setIsRecentSearchesHydrated(true);
      })
      .catch(() => {
        if (!isMounted) {
          return;
        }

        setIsRecentSearchesHydrated(true);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isRecentSearchesHydrated) {
      return;
    }

    persistRecentSearches(recentSearches).catch(() => undefined);
  }, [isRecentSearchesHydrated, recentSearches]);

  const saveRecentSearch = useCallback((value: string) => {
    const normalizedValue = value.trim();
    if (!normalizedValue) {
      return;
    }

    setRecentSearches(current => {
      const nextSearches = current.filter(item => item !== normalizedValue);
      return [normalizedValue, ...nextSearches].slice(0, MAX_RECENT_SEARCHES);
    });
  }, []);

  return { recentSearches, saveRecentSearch };
}
