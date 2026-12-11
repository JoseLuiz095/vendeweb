import { ShoppingBag, ShoppingCart, WalletCards, CalendarDays, Package, UserRound, Settings, Printer, Calculator, ClipboardList, Plus, MessageCircle, Megaphone, Dumbbell, Truck, Link2, type LucideIcon } from 'lucide-react';
export function operationIcon(route:string):LucideIcon {
  if(route.includes('queue=payment')||route.includes('financeiro'))return WalletCards;
  if(route.includes('queue=scheduled')||route.includes('appointments')||route.includes('rentals'))return CalendarDays;
  if(route.includes('queue=fulfillment'))return Truck;
  if(route.includes('vendas-presenciais'))return ShoppingCart;
  if(route.includes('produtos/novo'))return Plus;
  if(route.includes('estoque')||route.includes('produtos'))return Package;
  if(route.includes('clients'))return UserRound;
  if(route.includes('configuracoes'))return Settings;
  if(route.includes('calculadora'))return Calculator;
  if(route.includes('impressao'))return Printer;
  if(route.includes('fitness'))return Dumbbell;
  if(route.includes('followups'))return MessageCircle;
  if(route.includes('campaigns'))return Megaphone;
  if(route.includes('links'))return Link2;
  if(route.includes('pedidos'))return ShoppingBag;
  return ClipboardList;
}
