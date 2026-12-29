<?php

namespace App\Modules\Billing\Services;

use App\Modules\Billing\Models\BillPayment;
use App\Modules\Billing\Models\CreditNote;
use App\Modules\Billing\Models\Invoice;
use App\Modules\Billing\Models\InvoiceLine;
use App\Modules\Ordering\Support\Money;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Xlsx;
use Carbon\CarbonImmutable;
use Carbon\CarbonPeriod;
use Illuminate\Support\Collection;

/**
 * Excel workbooks for the accountant: one business day (summary, every bill, payments by
 * mode, GST by rate, cancelled bills, discounts, refunds) and a date range (one row per day,
 * then every bill, GST by rate and refunds). Money columns are numbers with two decimals.
 */
class BillExports
{
    public const BILL_HEAD = ['Bill no.', 'Date', 'Time', 'Status', 'Type', 'Customer', 'Phone', 'GSTIN', 'Table', 'Items', 'Discount', 'Taxable', 'CGST', 'SGST', 'Charges', 'Round off', 'Total', 'Paid', 'Refunded', 'Paid by'];

    public function __construct(private readonly DayReport $report) {}

    public function day(Tenant $tenant, string $date): Xlsx
    {
        $r = $this->report->build($tenant, $date);
        $invoices = Invoice::with(['payments', 'session.table'])->whereDate('business_date', $date)->orderBy('financial_year')->orderBy('sequence')->get();
        $valid = $invoices->where('status', '!=', 'void');
        $notes = CreditNote::with('invoice:id,number')->whereDate('business_date', $date)->orderBy('id')->get();
        $b = $r['bills'];

        $x = new Xlsx;
        $x->sheet('Summary', ['', 'Value'], [
            ['Business', $tenant->name],
            ['GSTIN', $tenant->gstin ?: '—'],
            ['Date', CarbonImmutable::parse($date)->format('d-m-Y')],
            ['Bills', $b['count']],
            ['First bill', $b['first'] ?: '—'],
            ['Last bill', $b['last'] ?: '—'],
            ['Cancelled bills', $b['voided']],
            ['Unpaid bills', $b['unpaid']],
            ['Items (before discount)', (float) $b['items_total']],
            ['Discount', (float) $b['discount']],
            ['Taxable value', (float) $b['taxable_value']],
            ['CGST', (float) $b['cgst']],
            ['SGST', (float) $b['sgst']],
            ['Packaging / delivery', (float) $b['charges']],
            ['Round off', (float) $b['round_off']],
            ['Bill total', (float) $b['total']],
            ['Refunds (credit notes)', (float) $r['refunds']['total']],
            ['Net sales', (float) Money::toRupees(Money::toPaise($b['total']) - Money::toPaise($r['refunds']['total']))],
            ['Orders', $r['orders']['count']],
            ['Average order', (float) $r['orders']['average']],
            ['Cash expected in drawer', (float) $r['cash']['expected']],
        ], money: [1]);
        $x->sheet('Bills', self::BILL_HEAD, $this->billRows($invoices, $tenant->timezone), money: range(9, 18), totals: true);
        $x->sheet('Payments', ['Mode', 'Count', 'Amount'], collect($r['payments'])->map(fn ($p) => [self::mode($p['mode']), $p['count'], (float) $p['amount']])
            ->concat(collect($r['outside_bills'])->map(fn ($p) => ['Without a bill · '.strtoupper($p['method']), $p['count'], (float) $p['amount']]))
            ->concat(collect($r['refunds']['by_mode'])->map(fn ($p) => ['Refund · '.self::mode($p['mode']), $p['count'], -(float) $p['amount']])), money: [2], totals: true);
        $x->sheet('GST by rate', ['GST %', 'Taxable', 'CGST', 'SGST', 'Total GST'], $this->gstRows($valid->pluck('id'), $notes), money: [1, 2, 3, 4], totals: true);
        $x->sheet('Cancelled', ['Bill no.', 'Time', 'Total', 'Reason'], $invoices->where('status', 'void')->map(fn (Invoice $i) => [$i->number, $this->time($i->issued_at, $tenant->timezone), (float) $i->total, $i->void_reason])->values(), money: [2]);
        $x->sheet('Discounts', ['Bill no.', 'Time', 'Items', 'Discount', 'Reason'], $valid->filter(fn (Invoice $i) => (float) $i->discount > 0)->map(fn (Invoice $i) => [$i->number, $this->time($i->issued_at, $tenant->timezone), (float) $i->items_total, (float) $i->discount, $i->discount_reason])->values(), money: [2, 3], totals: true);
        $x->sheet('Refunds', self::NOTE_HEAD, $this->noteRows($notes, $tenant->timezone), money: [6, 7, 8, 9], totals: true);

        return $x;
    }

    public const NOTE_HEAD = ['Credit note', 'Bill no.', 'Date', 'Time', 'Paid back by', 'Reason', 'Taxable', 'CGST', 'SGST', 'Total'];

    public function range(Tenant $tenant, string $from, string $to): Xlsx
    {
        $tz = $tenant->timezone;
        $invoices = Invoice::with(['payments', 'session.table'])->whereBetween('business_date', [$from, $to])->orderBy('business_date')->orderBy('financial_year')->orderBy('sequence')->get();
        $valid = $invoices->where('status', '!=', 'void');
        $notes = CreditNote::with('invoice:id,number')->whereBetween('business_date', [$from, $to])->orderBy('id')->get();
        $payments = BillPayment::whereBetween('business_date', [$from, $to])->where('mode', '!=', 'folio')->get();
        $byDay = $valid->groupBy(fn (Invoice $i) => $i->business_date->format('Y-m-d'));
        $voidByDay = $invoices->where('status', 'void')->countBy(fn (Invoice $i) => $i->business_date->format('Y-m-d'));
        $payByDay = $payments->groupBy(fn ($p) => $p->business_date->format('Y-m-d'));
        $notesByDay = $notes->groupBy(fn ($n) => $n->business_date->format('Y-m-d'));
        $p = fn ($rows, string $f) => (int) $rows->sum(fn ($r) => Money::toPaise($r->{$f}));

        $days = [];
        foreach (CarbonPeriod::create($from, $to) as $d) {
            $key = $d->format('Y-m-d');
            $bills = $byDay[$key] ?? collect();
            $pay = $payByDay[$key] ?? collect();
            $cn = $notesByDay[$key] ?? collect();
            $mode = fn (array $modes) => Money::toRupees($p($pay->whereIn('mode', $modes), 'amount'));
            $days[] = [
                $d->format('d-m-Y'), $bills->count(), $voidByDay[$key] ?? 0,
                (float) Money::toRupees($p($bills, 'items_total')), (float) Money::toRupees($p($bills, 'discount')), (float) Money::toRupees($p($bills, 'taxable_value')),
                (float) Money::toRupees($p($bills, 'cgst')), (float) Money::toRupees($p($bills, 'sgst')), (float) Money::toRupees($p($bills, 'charges')),
                (float) Money::toRupees($p($bills, 'round_off')), (float) Money::toRupees($p($bills, 'total')), (float) Money::toRupees($p($cn, 'total')),
                (float) Money::toRupees($p($bills, 'total') - $p($cn, 'total')),
                (float) $mode(['cash']), (float) $mode(['upi']), (float) $mode(['card']), (float) $mode(['online']), (float) $mode(['gift_card', 'app', 'other']),
            ];
        }

        $x = new Xlsx;
        $x->sheet('Day-wise', ['Date', 'Bills', 'Cancelled', 'Items', 'Discount', 'Taxable', 'CGST', 'SGST', 'Charges', 'Round off', 'Total', 'Refunds', 'Net', 'Cash', 'UPI', 'Card', 'Online', 'Other'], $days, money: range(3, 17), totals: true);
        $x->sheet('Bills', self::BILL_HEAD, $this->billRows($invoices, $tz), money: range(9, 18), totals: true);
        $x->sheet('GST by rate', ['GST %', 'Taxable', 'CGST', 'SGST', 'Total GST'], $this->gstRows($valid->pluck('id'), $notes), money: [1, 2, 3, 4], totals: true);
        $x->sheet('Refunds', self::NOTE_HEAD, $this->noteRows($notes, $tz), money: [6, 7, 8, 9], totals: true);

        return $x;
    }

    private function billRows(Collection $invoices, string $tz): Collection
    {
        return $invoices->map(fn (Invoice $i) => [
            $i->number, $i->business_date->format('d-m-Y'), $this->time($i->issued_at, $tz),
            match ($i->status) {
                'paid' => 'Paid', 'void' => 'Cancelled', default => 'Unpaid'
            },
            $i->kind === 'tax_invoice' ? 'Tax invoice' : 'Bill',
            $i->buyer['name'] ?? '', $i->buyer['phone'] ?? '', $i->buyer['gstin'] ?? '', $i->session?->table?->label ?? '',
            (float) $i->items_total, (float) $i->discount, (float) $i->taxable_value, (float) $i->cgst, (float) $i->sgst,
            (float) $i->charges, (float) $i->round_off, (float) $i->total, (float) $i->paid, (float) $i->credited,
            $i->payments->pluck('mode')->unique()->map(fn ($m) => self::mode($m))->implode(', '),
        ])->values();
    }

    /** Bill lines by GST rate, less the refunds' share. */
    private function gstRows(Collection $invoiceIds, Collection $notes): Collection
    {
        $rows = [];
        foreach (InvoiceLine::whereIn('invoice_id', $invoiceIds)->get() as $l) {
            $k = (string) (float) $l->tax_rate;
            $rows[$k]['taxable'] = ($rows[$k]['taxable'] ?? 0) + Money::toPaise($l->taxable_value);
            $rows[$k]['cgst'] = ($rows[$k]['cgst'] ?? 0) + Money::toPaise($l->cgst);
            $rows[$k]['sgst'] = ($rows[$k]['sgst'] ?? 0) + Money::toPaise($l->sgst);
        }
        foreach ($notes as $n) {
            foreach ($n->rates as $r) {
                $k = (string) (float) $r['rate'];
                foreach (['taxable', 'cgst', 'sgst'] as $f) {
                    $rows[$k][$f] = ($rows[$k][$f] ?? 0) - Money::toPaise($r[$f]);
                }
            }
        }
        ksort($rows, SORT_NUMERIC);

        return collect($rows)->map(fn ($r, $rate) => [(float) $rate, ($r['taxable'] ?? 0) / 100, ($r['cgst'] ?? 0) / 100, ($r['sgst'] ?? 0) / 100, (($r['cgst'] ?? 0) + ($r['sgst'] ?? 0)) / 100])->values();
    }

    private function noteRows(Collection $notes, string $tz): Collection
    {
        return $notes->map(fn (CreditNote $n) => [
            $n->number, $n->invoice?->number, $n->business_date->format('d-m-Y'), $this->time($n->issued_at, $tz), self::mode($n->mode), $n->reason,
            (float) $n->taxable_value, (float) $n->cgst, (float) $n->sgst, (float) $n->total,
        ])->values();
    }

    private function time($at, string $tz): string
    {
        return CarbonImmutable::parse($at)->setTimezone($tz)->format('h:i A');
    }

    public static function mode(string $m): string
    {
        return match ($m) {
            'upi' => 'UPI', 'gift_card' => 'Gift card', 'app' => 'Swiggy / Zomato', default => ucfirst($m)
        };
    }
}
