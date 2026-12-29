<?php

namespace App\Modules\Billing\Services;

use App\Models\User;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Billing\Models\CreditNote;
use App\Modules\Billing\Models\Invoice;
use App\Modules\Ordering\Support\Money;
use App\Support\ApiException;
use App\Support\Realtime\Live;
use Illuminate\Support\Facades\DB;

/**
 * Credit notes: money given back on a paid bill, in full or in part, numbered per financial
 * year (CN/2026-27/0001). The bill stays as it was; the credit note carries its share of the
 * bill's taxable value and GST per rate, which the GST report takes off that month's sales.
 * Several part refunds on one bill add up exactly to the bill when it is all given back.
 */
class CreditNotes
{
    public function __construct(private readonly Billing $billing) {}

    /** @param  ?float  $amount  null = everything not yet given back */
    public function issue(Invoice $invoice, ?float $amount, string $reason, string $mode, ?string $reference, ?User $by): CreditNote
    {
        return DB::transaction(function () use ($invoice, $amount, $reason, $mode, $reference, $by) {
            $invoice = Invoice::with(['lines', 'creditNotes'])->whereKey($invoice->id)->lockForUpdate()->firstOrFail();
            if ($invoice->status !== 'paid') {
                throw new ApiException('Only a paid bill can be refunded. Cancel an unpaid bill instead.', 422, 'not_refundable');
            }
            $total = Money::toPaise($invoice->total);
            $before = Money::toPaise($invoice->credited);
            $left = $total - $before;
            $give = $amount === null ? $left : Money::toPaise($amount);
            if ($left <= 0) {
                throw new ApiException('This bill has already been refunded in full.', 422, 'already_refunded');
            }
            if ($give <= 0 || $give > $left) {
                throw new ApiException('The refund can be up to ₹'.Money::toRupees($left).'.', 422, 'refund_too_large', ['field' => 'amount']);
            }
            $after = $before + $give;

            // Each rate's share so far = its bill amount × (refunded so far ÷ bill total); this note is the step.
            $done = [];
            foreach ($invoice->creditNotes as $cn) {
                foreach ($cn->rates as $r) {
                    $k = (string) (float) $r['rate'];
                    foreach (['taxable', 'cgst', 'sgst'] as $f) {
                        $done[$k][$f] = ($done[$k][$f] ?? 0) + Money::toPaise($r[$f]);
                    }
                }
            }
            $rates = [];
            $sums = ['taxable' => 0, 'cgst' => 0, 'sgst' => 0];
            foreach ($invoice->lines->groupBy(fn ($l) => (string) (float) $l->tax_rate) as $rate => $lines) {
                $row = ['rate' => (float) $rate];
                foreach (['taxable' => 'taxable_value', 'cgst' => 'cgst', 'sgst' => 'sgst'] as $f => $col) {
                    $bill = (int) $lines->sum(fn ($l) => Money::toPaise($l->{$col}));
                    $step = (int) round($bill * $after / $total) - ($done[$rate][$f] ?? 0);
                    $row[$f] = Money::toRupees($step);
                    $sums[$f] += $step;
                }
                $rates[] = $row;
            }

            [$fy, $now, $date] = $this->billing->periods($invoice->tenant()->first());
            $seq = (int) CreditNote::where('financial_year', $fy)->lockForUpdate()->max('sequence') + 1;
            $note = CreditNote::create([
                'invoice_id' => $invoice->id,
                'number' => sprintf('CN/%s/%04d', $fy, $seq),
                'financial_year' => $fy,
                'sequence' => $seq,
                'reason' => mb_substr(strip_tags($reason), 0, 200),
                'mode' => $mode,
                'reference' => $reference ? mb_substr(strip_tags($reference), 0, 80) : null,
                'taxable_value' => Money::toRupees($sums['taxable']),
                'cgst' => Money::toRupees($sums['cgst']),
                'sgst' => Money::toRupees($sums['sgst']),
                // Packaging / round-off share: what is left of the amount.
                'other' => Money::toRupees($give - $sums['taxable'] - $sums['cgst'] - $sums['sgst']),
                'total' => Money::toRupees($give),
                'rates' => $rates,
                'created_by' => $by?->id,
                'issued_at' => $now,
                'business_date' => $date,
            ]);
            $invoice->update(['credited' => Money::toRupees($after)]);
            AuditLog::record('bill.refund', $invoice, ['number' => $invoice->number, 'credit_note' => $note->number, 'amount' => $note->total, 'reason' => $note->reason]);
            Live::emit($invoice->tenant_id, 'orders', 'bill.changed', ['id' => $invoice->id, 'status' => $invoice->status]);

            return $note;
        });
    }

    public function present(CreditNote $n): array
    {
        return [
            'id' => $n->id,
            'number' => $n->number,
            'invoice' => ['id' => $n->invoice_id, 'number' => $n->invoice?->number],
            'reason' => $n->reason,
            'mode' => $n->mode,
            'reference' => $n->reference,
            'taxable_value' => $n->taxable_value,
            'cgst' => $n->cgst,
            'sgst' => $n->sgst,
            'total' => $n->total,
            'issued_at' => $n->issued_at->toIso8601String(),
            'business_date' => $n->business_date->format('Y-m-d'),
        ];
    }
}
