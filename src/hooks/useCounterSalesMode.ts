import { useCallback, useEffect, useRef, useState } from 'react';
import { counterSalesApi, counterSalesModeEvent } from '../services/counterSalesApi';

export function useCounterSalesMode(storeId: string) {
  const [state, setState] = useState({ store: '', enabled: false, loading: true, error: '' });
  const generation = useRef(0);
  const reload = useCallback(async () => {
    const version = ++generation.current;
    if (!storeId) { setState({ store: '', enabled: false, loading: false, error: '' }); return; }
    try {
      const mode = await counterSalesApi.mode(storeId);
      if (version === generation.current) setState({ store: storeId, enabled: mode.enabled, loading: false, error: '' });
    } catch (cause) {
      if (version === generation.current) setState({ store: storeId, enabled: false, loading: false, error: cause instanceof Error ? cause.message : 'Configuração indisponível.' });
    }
  }, [storeId]);
  useEffect(() => {
    setState({ store: storeId, enabled: false, loading: true, error: '' });
    void reload();
    const refresh = () => void reload();
    window.addEventListener(counterSalesModeEvent, refresh);
    return () => { ++generation.current; window.removeEventListener(counterSalesModeEvent, refresh); };
  }, [storeId, reload]);
  return { ...(state.store === storeId ? state : { enabled: false, loading: true, error: '' }), reload };
}
