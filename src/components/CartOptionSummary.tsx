import type { CartItem } from '../types';

export default function CartOptionSummary({ options }: { options: CartItem['options'] }) {
  if (!options.length) return null;

  const groups = new Map<string, CartItem['options']>();
  for (const option of options) {
    const choices = groups.get(option.groupId);
    if (choices) choices.push(option);
    else groups.set(option.groupId, [option]);
  }
  return <span className="cart-option-summary">
    {Array.from(groups, ([groupId, choices]) => <span key={groupId}>
      <b>{choices[0].groupName}:</b>{' '}
      {choices.map((choice) => choice.quantity > 1 ? `${choice.itemName} ×${choice.quantity}` : choice.itemName).join(', ')}
    </span>)}
  </span>;
}