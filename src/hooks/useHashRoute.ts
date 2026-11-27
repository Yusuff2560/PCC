import { useCallback, useEffect, useState } from 'react';
import type { Route } from '../types';

const ROUTES: Route[] = ['ekranlar', 'guncellemeler', 'indirmeler', 'ayarlar'];

function parseHash(): Route {
  const value = window.location.hash.replace(/^#\/?/, '');
  return ROUTES.includes(value as Route) ? (value as Route) : 'ekranlar';
}

export function useHashRoute(): { route: Route; navigate: (route: Route) => void } {
  const [route, setRoute] = useState<Route>(parseHash);

  useEffect(() => {
    const onHashChange = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((next: Route) => {
    if (window.location.hash !== `#/${next}`) {
      window.location.hash = `/${next}`;
    } else {
      setRoute(next);
    }
  }, []);

  return { route, navigate };
}
