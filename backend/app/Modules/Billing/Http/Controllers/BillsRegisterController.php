<?php

namespace App\Modules\Billing\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Billing\Models\BillPayment;
use App\Modules\Billing\Models\CreditNote;
use App\Modules\Billing\Models\Invoice;
use App\Modules\Billing\Services\BillExports;
use App\Modules\Billing\Services\Billing;
use App\Modules\Billing\Services\BillingSettings;
use App\Modules\Billing\Services\BillPresenter;
use App\Modules\Billing\Services\CreditNotes;
use App\Modules\Ordering\Support\Money;
use App\Modules\Tenancy\Support\TenantContext;
use App\Support\ApiException;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

/**
 * The bills register (every bill, searched and filtered, with totals by payment mode), refunds
 * as credit notes, prints (the second one is a DUPLICATE), Excel exports, and bill settings.
 */
class BillsRegisterController extends Controller
{
    public function __construct(
        private readonly TenantContext $context,
        private readonly Billing $billing,
        private readonly BillPresenter $presenter,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $f = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
            'fy' => ['nullable', 'string', 'size:7'],
            'q' => ['nullable', 'string', 'max:60'],
            'status' => ['nullable', Rule::in(['unpaid', 'paid', 'void', 'refunded'])],
            'mode' => ['nullable', Rule::in(BillPayment::MODES)],
            'kind' => ['nullable', Rule::in(['tax_invoice', 'bill'])],
            'sort' => ['nullable', Rule::in(['number', 'date', 'total'])],
            'dir' => ['nullable', Rule::in(['asc', 'desc'])],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:10', 'max:100'],
        ]);
        $base = $this->filtered($f);
        $dir = $f['dir'] ?? 'desc';
        $sorted = (clone $base)->with(['payments', 'session.table'])
            ->when(($f['sort'] ?? 'number') === 'total', fn ($q) => $q->orderBy('total', $dir))
            ->when(($f['sort'] ?? 'number') === 'date', fn ($q) => $q->orderBy('issued_at', $dir))
            ->orderBy('financial_year', $dir)->orderBy('sequence', $dir);
        $page = $sorted->paginate($f['per_page'] ?? 25);

        // Totals over every matching bill (not only this page); cancelled bills are counted, not summed.
        $valid = (clone $base)->where('status', '!=', 'void');
        $ids = (clone $valid)->select('id');
        $byMode = BillPayment::whereIn('invoice_id', $ids)->where('mode', '!=', 'folio')->selectRaw('mode, COUNT(*) as n, SUM(amount) as amount')->groupBy('mode')->get()
            ->map(fn ($r) => ['mode' => $r->mode, 'count' => (int) $r->n, 'amount' => Money::toRupees(Money::toPaise($r->amount))])->values();
        $sum = fn (string $col) => Money::toRupees(Money::toPaise((clone $valid)->sum($col)));

        return $this->ok([
            'rows' => collect($page->items())->map(fn (Invoice $i) => [
                'id' => $i->id,
                'number' => $i->number,
                'kind' => $i->kind,
                'status' => $i->status,
                'business_date' => $i->business_date->format('Y-m-d'),
                'issued_at' => $i->issued_at->toIso8601String(),
                'buyer' => $i->buyer,
                'table' => $i->session?->table?->label,
                'taxable_value' => $i->taxable_value,
                'tax' => Money::toRupees(Money::toPaise($i->cgst) + Money::toPaise($i->sgst)),
                'discount' => $i->discount,
                'total' => $i->total,
                'paid' => $i->paid,
                'credited' => $i->credited,
                'modes' => $i->payments->pluck('mode')->unique()->values(),
            ])->values(),
            'meta' => ['page' => $page->currentPage(), 'per_page' => $page->perPage(), 'total' => $page->total(), 'last_page' => $page->lastPage()],
            'summary' => [
                'count' => (clone $valid)->count(),
                'void' => (clone $base)->where('status', 'void')->count(),
                'unpaid' => (clone $base)->where('status', 'unpaid')->count(),
                'total' => $sum('total'),
                'paid' => $sum('paid'),
                'credited' => $sum('credited'),
                'tax' => Money::toRupees(Money::toPaise((clone $valid)->sum('cgst')) + Money::toPaise((clone $valid)->sum('sgst'))),
                'by_mode' => $byMode,
            ],
            'range' => ['from' => $f['from'] ?? null, 'to' => $f['to'] ?? null],
        ]);
    }

    /** Excel of a date range: one row per day, every bill, GST by rate, refunds. */
    public function export(Request $request, BillExports $exports): Response
    {
        $tenant = $this->context->require();
        $f = $request->validate([
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);
        if (CarbonImmutable::parse($f['from'])->diffInDays(CarbonImmutable::parse($f['to'])) > 366) {
            throw new ApiException('Choose up to a year at a time.', 422, 'range_too_long', ['field' => 'from']);
        }

        return $exports->range($tenant, $f['from'], $f['to'])->download("bills-{$f['from']}-to-{$f['to']}.xlsx");
    }

    /** Excel of one business day (the day-end report in sheets). */
    public function dayExcel(Request $request, BillExports $exports): Response
    {
        $tenant = $this->context->require();
        $date = $request->validate(['date' => ['nullable', 'date_format:Y-m-d']])['date'] ?? $this->billing->periods($tenant)[2];

        return $exports->day($tenant, $date)->download("day-report-{$date}.xlsx");
    }

    /** A bill is being printed: returns which copy this is (2+ = DUPLICATE). */
    public function printed(int $id): JsonResponse
    {
        $invoice = Invoice::findOrFail($id);
        $invoice->increment('print_count');

        return $this->ok(['copy' => $invoice->print_count]);
    }

    public function pdf(int $id): Response
    {
        $invoice = Invoice::findOrFail($id);
        $tenant = $this->context->require();
        $duplicate = $invoice->print_count > 0;
        $invoice->increment('print_count');

        return $this->presenter->pdf($invoice, $tenant->timezone, (bool) $tenant->is_demo, $duplicate)
            ->download(str_replace('/', '-', $invoice->number).($duplicate ? '-duplicate' : '').'.pdf');
    }

    /** Give money back on a paid bill: a credit note for all or part of it. */
    public function refund(Request $request, CreditNotes $notes, int $id): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['nullable', 'numeric', 'min:1', 'max:10000000'],
            'reason' => ['required', 'string', 'min:3', 'max:200'],
            'mode' => ['required', Rule::in(CreditNote::MODES)],
            'reference' => ['nullable', 'string', 'max:80'],
        ]);
        $invoice = Invoice::findOrFail($id);
        $note = $notes->issue($invoice, isset($data['amount']) ? (float) $data['amount'] : null, $data['reason'], $data['mode'], $data['reference'] ?? null, $request->user());

        return $this->created(['credit_note' => $notes->present($note->load('invoice')), 'bill' => $this->presenter->present($invoice->fresh())], "Credit note {$note->number} issued.");
    }

    public function creditNotes(Request $request, CreditNotes $notes): JsonResponse
    {
        $f = $request->validate(['from' => ['nullable', 'date_format:Y-m-d'], 'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from']]);
        $q = CreditNote::with('invoice:id,number')->orderByDesc('id');
        if (! empty($f['from'])) {
            $q->whereBetween('business_date', [$f['from'], $f['to'] ?? $f['from']]);
        }

        return $this->ok($q->limit(200)->get()->map(fn (CreditNote $n) => $notes->present($n))->values());
    }

    public function creditNotePdf(int $id): Response
    {
        $note = CreditNote::with('invoice')->findOrFail($id);
        $tenant = $this->context->require();

        return $this->presenter->creditNotePdf($note, $tenant->timezone, (bool) $tenant->is_demo)->download(str_replace('/', '-', $note->number).'.pdf');
    }

    public function settings(BillingSettings $settings): JsonResponse
    {
        [$fy] = $this->billing->periods($this->context->require());

        return $this->ok($settings->get() + ['next_number' => sprintf('%s/%s/%04d', $settings->prefix(), $fy, (int) Invoice::where('financial_year', $fy)->max('sequence') + 1)]);
    }

    public function saveSettings(Request $request, BillingSettings $settings): JsonResponse
    {
        $data = $request->validate(BillingSettings::rules(), ['prefix.regex' => 'Use letters, numbers and - only (like BLR or MAIN-2).']);
        $settings->save($data);

        return $this->ok($this->settings($settings)->getData(true)['data'], 'Saved.');
    }

    /** @param  array<string, mixed>  $f */
    private function filtered(array $f): Builder
    {
        $q = Invoice::query();
        if (! empty($f['fy'])) {
            $q->where('financial_year', $f['fy']);
        }
        if (! empty($f['from'])) {
            $q->where('business_date', '>=', $f['from']);
        }
        if (! empty($f['to'])) {
            $q->where('business_date', '<=', $f['to']);
        }
        if (empty($f['fy']) && empty($f['from']) && empty($f['to'])) {
            $q->whereDate('business_date', $this->billing->periods($this->context->require())[2]);
        }
        match ($f['status'] ?? null) {
            'refunded' => $q->where('credited', '>', 0),
            null => null,
            default => $q->where('status', $f['status']),
        };
        if (! empty($f['kind'])) {
            $q->where('kind', $f['kind']);
        }
        if (! empty($f['mode'])) {
            $q->whereHas('payments', fn ($p) => $p->where('mode', $f['mode']));
        }
        if (($term = trim((string) ($f['q'] ?? ''))) !== '') {
            $like = '%'.addcslashes($term, '%_\\').'%';
            $digits = preg_replace('/\D/', '', $term);
            $q->where(function ($w) use ($like, $term, $digits) {
                $w->where('number', 'like', $like)
                    ->orWhere('buyer->name', 'like', $like)
                    ->orWhere('buyer->gstin', 'like', strtoupper($like));
                if (strlen($digits) >= 4) {
                    $w->orWhere('buyer->phone', 'like', '%'.$digits.'%');
                }
                if (is_numeric($term)) {
                    $w->orWhere('total', (float) $term);
                }
            });
        }

        return $q;
    }
}
