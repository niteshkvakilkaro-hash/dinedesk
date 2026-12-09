import { describe, expect, it } from 'vitest';
import { billText, type TableView } from './table';

const item = (name: string, quantity: number, unit_price: string) => ({ name, quantity, unit_price, variant_name: null, addons: [], food_type: 'veg' });

describe('billText', () => {
  const view = {
    label: 'T4', area: null, seats: 4, open_requests: [],
    session: {
      opened_at: '', bill_requested: false,
      orders: [{ number: 1, items: [item('Paneer Tikka', 2, '280'), item('Butter Naan', 3, '60')] }],
      totals: { subtotal: '740', tax_total: '37', packaging_fee: '0', total: '777', paid: '200', due: '577', prices_include_tax: false },
    },
  } as unknown as TableView;
  const opts = { name: 'Haveli', heading: 'Table T4', total: 'Total', due: 'Due', money: (v: number | string) => `₹${v}`, dish: (i: { name: string | null }) => i.name ?? '' };

  it('lists every dish with the total and what is still due', () => {
    expect(billText(view, opts)).toBe('Haveli · Table T4\n\n2 × Paneer Tikka · ₹560\n3 × Butter Naan · ₹180\n\nTotal: ₹777\nDue: ₹577');
  });
  it('is empty before anything is ordered', () => {
    expect(billText({ ...view, session: null }, opts)).toBe('');
  });
});
