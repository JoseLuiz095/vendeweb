import { useCallback, useEffect, useRef, useState } from 'react';
import { stockLocationsApi, type ProductLocationStock, type StockLocation } from '../services/stockLocationsApi';

type DefaultStock = { location: StockLocation; balances: ProductLocationStock[] };

export function useDefaultOrderStock(storeId: string, enabled: boolean) {
  const [stock, setStock] = useState<DefaultStock>();
  const version = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++version.current;
    const [locations, balances] = await stockLocationsApi.list(storeId);
    if (request !== version.current) return;
    const location = locations.find((candidate) => candidate.active && candidate.is_default);
    setStock(location ? { location, balances: balances.filter((row) => row.location_id === location.id) } : undefined);
  }, [storeId]);

  useEffect(() => {
    if (enabled) void refresh().catch(() => {});
    return () => { version.current++; };
  }, [enabled, refresh]);

  return { stock: enabled && stock?.location.store_id === storeId ? stock : undefined, refresh };
}
