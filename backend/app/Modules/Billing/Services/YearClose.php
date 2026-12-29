<?php

namespace App\Modules\Billing\Services;

use App\Models\User;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Billing\Models\CreditNote;
use App\Modules\Billing\Models\Invoice;
use App\Modules\Billing\Models\InvoiceLine;
use App\Modules\Billing\Models\YearLock;
use App\Modules\Finance\Models\Expense;
use App\Modules\Ordering\Support\Money;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\ApiException;
use Carbon\CarbonImmutable;

/**
 * Financial years (April–March): the year summary (month by month sales, GST, refunds and
 * expenses) and closing the books once a year is over. A closed year's bills can't be paid,
 * cancelled or refunded, and its expenses can't be added, changed or deleted.
 */
class YearClose
{
    public function __construct(private readonly Billing $billing) {}

    /** "2025-26" for a date. */
    public static function yearOf(string $date): string
    {
        $d = CarbonImmutable::parse($date);
        $start = $d->month >= 4 ? $d->year : $d->year - 1;

        return sprintf('%d-%02d', $start, ($start + 1) % 100);
    }

    /** [first day, last day] of "2025-26". */
    public static function bounds(string $fy): array
    {
        $start = (int) substr($fy, 0, 4);

        return [sprintf('%d-04-01', $start), sprintf('%d-03-31', $start + 1)];
    }

    public static function valid(string $fy): bool
    {
        return (bool) preg_match('/^(\d{4})-(\d{2})$/', $fy, $m) && (((int) $m[1] + 1) % 100) === (int) $m[2];
    }

    /** This year, last year, and every earlier year that has bills: newest first. */
    public function years(Tenant $tenant): array
    {
        [$current, , $today] = $this->billing->periods($tenant);
        $start = (int) substr($current, 0, 4);
        $years = collect([$current, sprintf('%d-%02d', $start - 1, $start % 100)])
            ->merge(Invoice::distinct()->pluck('financial_year'))->unique()->sortDesc()->values();
        $locks = YearLock::with('lockedBy:id,name')->get()->keyBy('financial_year');

        return $years->map(function (string $fy) use ($today, $locks) {
            [$from, $to] = self::bounds($fy);
            $lock = $locks->get($fy);

            return [
                'year' => $fy,
                'label' => 'FY '.$fy,
                'from' => $from,
                'to' => $to,
                'over' => $today > $to,
                'locked' => (bool) $lock,
                'locked_at' => $lock?->created_at?->toIso8601String(),
                'locked_by' => $lock?->lockedBy?->name,
                'unpaid' => Invoice::where('financial_year', $fy)->where('status', 'unpaid')->count(),
            ];
        })->all();
    }

    public function lock(Tenant $tenant, string $fy, User $by): YearLock
    {
        [, $to] = self::bounds($fy);
        if ($this->billing->periods($tenant)[2] <= $to) {
            throw new ApiException("FY {$fy} runs until 31 March. Close it after the year is over.", 422, 'year_not_over');
        }
        if ($this->billing->isLocked($fy)) {
            throw new ApiException("FY {$fy} is already closed.", 422, 'already_locked');
        }
        if ($n = Invoice::where('financial_year', $fy)->where('status', 'unpaid')->count()) {
            throw new ApiException("{$n} bill(s) from FY {$fy} are still unpaid. Take the payment or cancel them first.", 422, 'unpaid_bills');
        }
        $lock = YearLock::create(['financial_year' => $fy, 'locked_by' => $by->id]);
        AuditLog::record('year.locked', $lock, ['year' => $fy]);

        return $lock;
    }

    public function unlock(string $fy, string $reason): void
    {
        $lock = YearLock::where('financial_year', $fy)->firstOrFail();
        AuditLog::record('year.unlocked', $lock, ['year' => $fy, 'reason' => strip_tags($reason)]);
        $lock->delete();
    }

    /** Expenses of a closed year stay as they are. */
    public function assertDateOpen(string $date): void
    {
        $fy = self::yearOf($date);
        if ($this->billing->isLocked($fy)) {
            throw new ApiException("The books for FY {$fy} are closed. Expenses for that year can't be changed.", 422, 'year_locked');
        }
    }

    /** Month by month for the year (only bills: what the GST return is built from), with expenses. */
    public function summary(Tenant $tenant, string $fy): array
    {
        [$from, $to] = self::bounds($fy);
        $bills = Invoice::whereBetween('business_date', [$from, $to])->where('status', '!=', 'void')->get();
        $notes = CreditNote::whereBetween('business_date', [$from, $to])->get();
        $expenses = Expense::whereBetween('date', [$from, $to])->get();
        $p = fn ($rows, string $f) => (int) $rows->sum(fn ($r) => Money::toPaise($r->{$f}));
        $month = fn ($d) => CarbonImmutable::parse($d)->format('Y-m');

        $months = [];
        $totals = array_fill_keys(['bills', 'taxable', 'cgst', 'sgst', 'total', 'refunds', 'refund_tax', 'net', 'expenses'], 0);
        for ($m = CarbonImmutable::parse($from); $m->format('Y-m-d') <= $to; $m = $m->addMonth()) {
            $key = $m->format('Y-m');
            $b = $bills->filter(fn ($i) => $month($i->business_date) === $key);
            $n = $notes->filter(fn ($i) => $month($i->business_date) === $key);
            $e = $expenses->filter(fn ($i) => $month($i->date) === $key);
            $row = [
                'bills' => $b->count(),
                'taxable' => $p($b, 'taxable_value') - $p($n, 'taxable_value'),
                'cgst' => $p($b, 'cgst') - $p($n, 'cgst'),
                'sgst' => $p($b, 'sgst') - $p($n, 'sgst'),
                'total' => $p($b, 'total'),
                'refunds' => $p($n, 'total'),
                'refund_tax' => $p($n, 'cgst') + $p($n, 'sgst'),
                'net' => $p($b, 'total') - $p($n, 'total'),
                'expenses' => $p($e, 'amount'),
            ];
            foreach ($row as $k => $v) {
                $totals[$k] += $v;
            }
            $months[] = ['month' => $key, 'label' => $m->format('M Y')] + $this->rupees($row, ['bills']);
        }

        $rates = [];
        foreach (InvoiceLine::whereIn('invoice_id', $bills->pluck('id'))->get() as $l) {
            $k = (string) (float) $l->tax_rate;
            $rates[$k] = [
                'taxable' => ($rates[$k]['taxable'] ?? 0) + Money::toPaise($l->taxable_value),
                'tax' => ($rates[$k]['tax'] ?? 0) + Money::toPaise($l->cgst) + Money::toPaise($l->sgst),
            ];
        }
        foreach ($notes as $n) {
            foreach ($n->rates as $r) {
                $k = (string) (float) $r['rate'];
                $rates[$k]['taxable'] = ($rates[$k]['taxable'] ?? 0) - Money::toPaise($r['taxable']);
                $rates[$k]['tax'] = ($rates[$k]['tax'] ?? 0) - Money::toPaise($r['cgst']) - Money::toPaise($r['sgst']);
            }
        }
        ksort($rates, SORT_NUMERIC);
        $lock = YearLock::with('lockedBy:id,name')->where('financial_year', $fy)->first();

        return [
            'year' => $fy,
            'from' => $from,
            'to' => $to,
            'business' => ['name' => $tenant->name, 'gstin' => $tenant->gstin],
            'locked' => (bool) $lock,
            'locked_at' => $lock?->created_at?->toIso8601String(),
            'months' => $months,
            'totals' => $this->rupees($totals, ['bills']),
            'gst_by_rate' => collect($rates)->map(fn ($r, $rate) => ['rate' => (float) $rate, 'taxable' => Money::toRupees($r['taxable']), 'tax' => Money::toRupees($r['tax'])])->values()->all(),
            'expenses_by_category' => $expenses->groupBy('category')->map(fn ($rows, $k) => ['category' => $k, 'amount' => Money::toRupees($p($rows, 'amount'))])->sortByDesc(fn ($r) => (float) $r['amount'])->values()->all(),
            'first_bill' => Invoice::where('financial_year', $fy)->orderBy('sequence')->value('number'),
            'last_bill' => Invoice::where('financial_year', $fy)->orderByDesc('sequence')->value('number'),
            'cancelled' => Invoice::where('financial_year', $fy)->where('status', 'void')->count(),
            'credit_notes' => $notes->count(),
        ];
    }

    private function rupees(array $row, array $keep): array
    {
        return collect($row)->map(fn ($v, $k) => in_array($k, $keep, true) ? $v : Money::toRupees((int) $v))->all();
    }
}
