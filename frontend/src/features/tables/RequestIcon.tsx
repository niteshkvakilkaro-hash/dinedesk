import { BellRing, GlassWater, IndianRupee, ReceiptText, Utensils } from 'lucide-react';

/** Icon for a request from a table's QR (waiter, bill, paid by UPI, water, cutlery). */
export function RequestIcon({ type, className = 'h-4 w-4' }: { type: string; className?: string }) {
  const Icon = type === 'paid' ? IndianRupee : type === 'bill' ? ReceiptText : type === 'water' ? GlassWater : type === 'cutlery' ? Utensils : BellRing;
  return <Icon className={className} aria-hidden="true" />;
}
