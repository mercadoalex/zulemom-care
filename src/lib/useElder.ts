import { useEffect, useState } from 'react';
import { getClient } from './client';
import type { ElderLite } from './types';

/** Elders visible to the user and the selected one (the first by default). */
export function useElder() {
  const [elders, setElders] = useState<ElderLite[]>([]);
  const [elderId, setElderId] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    getClient()
      .models.Elder.list()
      .then(({ data }) => {
        if (!active) return;
        setElders(data);
        setElderId((id) => id || data[0]?.id || '');
        setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  return { elders, elder: elders.find((e) => e.id === elderId), setElderId, loaded };
}
