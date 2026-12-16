import { useMemo, useState } from 'react';
import { useStore } from '../../../contexts/StoreContext';
import type { CommercialSuiteData } from '../../../services/commercialSuiteStore';
import { searchCommercialCustomers, type CommercialCustomer } from '../../../utils/commercialCustomerSearch';

export default function CommercialCustomerLookup({ suite, onSelect }: { suite: CommercialSuiteData; onSelect: (customer: CommercialCustomer) => void }) {
  const { settings, orders } = useStore();
  const [query, setQuery] = useState('');
  const matches = useMemo(() => searchCommercialCustomers([
    ...suite.customers.map(c => ({ name: c.name, phone: c.phone, doc: c.doc })),
    ...orders.filter(o => o.storeId === settings.id).map(o => ({ name: o.customerName, phone: o.customerPhone, address: o.deliveryAddress })),
    ...suite.serviceOrders.map(o => ({ name: o.customerName, phone: o.customerPhone, doc: o.customerDoc })),
    ...suite.creditAccounts.map(o => ({ name: o.customerName, phone: o.customerPhone, doc: o.customerDoc })),
    ...suite.quotes.map(o => ({ name: o.customerName, phone: o.customerPhone, address: o.customerAddress })),
    ...suite.agenda.map(o => ({ name: o.customerName, phone: o.customerPhone, address: o.address })),
  ], query), [suite, orders, settings.id, query]);
  return <div className="ops-stack full">
    <label>Buscar cliente existente<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Nome ou WhatsApp" autoComplete="off" /></label>
    {matches.length > 0 && <div className="ops-stack" aria-label="Clientes encontrados">
      {matches.map((customer, index) => <button key={index} type="button" className="secondary-button compact-button" onClick={() => { onSelect(customer); setQuery(''); }}>
        {customer.name}{customer.phone ? ' · ' + customer.phone : ''}{customer.doc ? ' · Doc. final ' + customer.doc.slice(-4) : ''}{customer.address ? ' · Com endereço' : ''}
      </button>)}
    </div>}
  </div>;
}
