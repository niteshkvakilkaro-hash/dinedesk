<?php

namespace App\Modules\Billing\Services;

use App\Modules\Billing\Models\BillPayment;
use App\Modules\Billing\Models\CreditNote;
use App\Modules\Billing\Models\DayClosing;
use App\Modules\Billing\Models\Invoice;
use App\Modules\Hotel\Models\FolioPayment;
use App\Modules\Loyalty\Models\GiftCardTransaction;
use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\Models\OrderItem;
use App\Modules\Ordering\Support\Money;
use App\Modules\Tables\Models\TableSession;
use App\Modules\Tenancy\Models\Tenant;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Day-end report for one business day (business timezone), from real records only:
 *  - bills issued that day (GST, discounts, round-off) and money received by mode
 *  - every order placed that day by type and channel, cancellations, top dishes
 *  - orders paid outside a bill (website cash-on-delivery / counter orders that were
 *    completed without a POS bill), shown separately
 *  - what is still open (tables, unbilled orders), and the cash expected in the drawer
 */
class DayReport
{
    public function build(Tenant $tenant, string $date, float $openingCash = 0): array
    {
        $tz = $tenant->timezone;
        $from = CarbonImmutable::createFromFormat('Y-m-d H:i', "{$date} 00:00", $tz)->utc();
        $to = $from->addDay();

        $invoices = Invoice::whereDate('business_date', $date)->where('status', '!=', 'void')->get();
        $voided = Invoice::whereDate('business_date', $date)->where('status', 'void')->count();
        $sum = fn ($rows, string $field) => Money::toRupees($rows->sum(fn ($r) => Money::toPaise($r->{$field})));

        // Hotel check-out bills are settled from the stay's folio: that money is counted below, on the day it came in.
        $payments = BillPayment::whereDate('business_date', $date)->where('mode', '!=', 'folio')->get()->groupBy('mode')
            ->map(fn ($rows, $mode) => ['mode' => $mode, 'count' => $rows->count(), 'amount' => $sum($rows, 'amount')])->values();

        $orders = Order::where('placed_at', '>=', $from)->where('placed_at', '<', $to)->get();
        $live = $orders->filter(fn (Order $o) => $o->status !== 'cancelled' && ! ($o->payment_method === 'online' && $o->payment_status !== 'paid'));
        $cancelled = $orders->where('status', 'cancelled');

        // Paid orders with no bill (e.g. website orders paid on delivery and completed on the Orders board).
        $billedIds = DB::table('invoice_order')->join('invoices', 'invoices.id', '=', 'invoice_order.invoice_id')
            ->where('invoices.status', '!=', 'void')->whereIn('invoice_order.order_id', $live->pluck('id'))->pluck('invoice_order.order_id');
        $unbilledPaid = $live->whereNotIn('id', $billedIds)->where('payment_status', 'paid');
        $outside = $unbilledPaid->groupBy('payment_method')->map(fn ($rows, $m) => ['method' => $m, 'count' => $rows->count(), 'amount' => $sum($rows, 'total')])->values();

        $top = OrderItem::query()->whereIn('order_id', $live->pluck('id'))
            ->select('name', DB::raw('SUM(quantity) as qty'), DB::raw('SUM(line_total) as amount'))
            ->groupBy('name')->orderByDesc('qty')->limit(10)->get()
            ->map(fn ($r) => ['name' => $r->name, 'quantity' => (int) $r->qty, 'amount' => Money::toRupees(Money::toPaise($r->amount))]);

        $cashBills = Money::toPaise($payments->firstWhere('mode', 'cash')['amount'] ?? 0);
        $cashOutside = (int) $unbilledPaid->whereIn('payment_method', ['cod', 'counter'])->sum(fn ($o) => Money::toPaise($o->total));
        // Gift cards sold today (money taken, not sales: GST applies when they are spent).
        $cards = GiftCardTransaction::where('type', 'issue')->where('created_at', '>=', $from)->where('created_at', '<', $to)->get();
        $cardsByMode = $cards->groupBy(fn ($t) => $t->mode ?? 'other')->map(fn ($rows, $mode) => ['mode' => $mode, 'count' => $rows->count(), 'amount' => $sum($rows, 'amount')])->values();
        $cashCards = (int) $cards->where('mode', 'cash')->sum(fn ($t) => Money::toPaise($t->amount));
        // Hotel: advances, payments and refunds for stays taken today (by mode; refunds take money out).
        $folio = FolioPayment::whereDate('business_date', $date)->get();
        $signed = fn ($p) => ($p->kind === 'refund' ? -1 : 1) * Money::toPaise($p->amount);
        $hotelByMode = $folio->groupBy('mode')->map(fn ($rows, $mode) => ['mode' => $mode, 'count' => $rows->count(), 'amount' => Money::toRupees($rows->sum($signed))])->values();
        $cashHotel = (int) $folio->where('mode', 'cash')->sum($signed);
        // Refunds on paid bills (credit notes) issued today; cash refunds come out of the drawer.
        $notes = CreditNote::whereDate('business_date', $date)->get();
        $cashRefunds = (int) $notes->where('mode', 'cash')->sum(fn ($n) => Money::toPaise($n->total));
        $expected = Money::toPaise($openingCash) + $cashBills + $cashOutside + $cashCards + $cashHotel - $cashRefunds;

        return [
            'date' => $date,
            'business' => ['name' => $tenant->name, 'gstin' => $tenant->gstin],
            'bills' => [
                'count' => $invoices->count(),
                'first' => $invoices->sortBy('sequence')->first()?->number,
                'last' => $invoices->sortBy('sequence')->last()?->number,
                'voided' => $voided,
                'items_total' => $sum($invoices, 'items_total'),
                'discount' => $sum($invoices, 'discount'),
                'taxable_value' => $sum($invoices, 'taxable_value'),
                'cgst' => $sum($invoices, 'cgst'),
                'sgst' => $sum($invoices, 'sgst'),
                'charges' => $sum($invoices, 'charges'),
                'round_off' => $sum($invoices, 'round_off'),
                'total' => $sum($invoices, 'total'),
                'unpaid' => $invoices->where('status', 'unpaid')->count(),
            ],
            'payments' => $payments,
            'refunds' => [
                'count' => $notes->count(),
                'total' => $sum($notes, 'total'),
                'tax' => Money::toRupees((int) $notes->sum(fn ($n) => Money::toPaise($n->cgst) + Money::toPaise($n->sgst))),
                'by_mode' => $notes->groupBy('mode')->map(fn ($rows, $mode) => ['mode' => $mode, 'count' => $rows->count(), 'amount' => $sum($rows, 'total')])->values(),
            ],
            'outside_bills' => $outside,
            'gift_cards_sold' => $cardsByMode,
            'hotel' => [
                'by_mode' => $hotelByMode,
                'advances' => Money::toRupees((int) $folio->where('kind', 'advance')->sum(fn ($p) => Money::toPaise($p->amount))),
                'refunds' => Money::toRupees((int) $folio->where('kind', 'refund')->sum(fn ($p) => Money::toPaise($p->amount))),
                'net' => Money::toRupees((int) $folio->sum($signed)),
            ],
            'orders' => [
                'count' => $live->count(),
                'value' => $sum($live, 'total'),
                'by_type' => $live->groupBy('type')->map(fn ($r, $k) => ['key' => $k, 'count' => $r->count(), 'amount' => $sum($r, 'total')])->values(),
                'by_source' => $live->groupBy('source')->map(fn ($r, $k) => ['key' => $k, 'count' => $r->count(), 'amount' => $sum($r, 'total')])->values(),
                'cancelled' => ['count' => $cancelled->count(), 'amount' => $sum($cancelled, 'total')],
                'average' => $live->count() ? Money::toRupees(intdiv($live->sum(fn ($o) => Money::toPaise($o->total)), $live->count())) : '0.00',
            ],
            'top_items' => $top,
            'open' => [
                'tables' => TableSession::where('status', 'open')->count(),
                'unbilled_orders' => Order::whereNull('table_session_id')->where('payment_method', '!=', 'room')->where('payment_status', 'unpaid')->whereNotIn('status', ['cancelled'])
                    ->where('placed_at', '>=', $from)->where('placed_at', '<', $to)->whereNotIn('id', DB::table('invoice_order')->select('order_id'))->count(),
                'unpaid_bills' => Invoice::where('status', 'unpaid')->count(),
            ],
            'cash' => [
                'opening' => Money::toRupees(Money::toPaise($openingCash)),
                'from_bills' => Money::toRupees($cashBills),
                'outside_bills' => Money::toRupees($cashOutside),
                'gift_cards' => Money::toRupees($cashCards),
                'hotel' => Money::toRupees($cashHotel),
                'refunds' => Money::toRupees($cashRefunds),
                'expected' => Money::toRupees($expected),
            ],
            'closing' => ($c = DayClosing::whereDate('business_date', $date)->first()) ? [
                'opening_cash' => $c->opening_cash, 'counted_cash' => $c->counted_cash, 'expected_cash' => $c->expected_cash,
                'difference' => $c->difference, 'notes' => $c->notes, 'closed_at' => $c->updated_at->toIso8601String(),
            ] : null,
        ];
    }

    /** Close the day: keep the figures as they were and the cash count. Closing again updates it. */
    public function close(Tenant $tenant, string $date, float $opening, float $counted, ?string $notes, int $userId): DayClosing
    {
        $report = $this->build($tenant, $date, $opening);
        $expected = Money::toPaise($report['cash']['expected']);

        return DayClosing::updateOrCreate(['business_date' => $date], [
            'opening_cash' => Money::toRupees(Money::toPaise($opening)),
            'expected_cash' => Money::toRupees($expected),
            'counted_cash' => Money::toRupees(Money::toPaise($counted)),
            'difference' => Money::toRupees(Money::toPaise($counted) - $expected),
            'notes' => $notes ? strip_tags($notes) : null,
            'summary' => $report,
            'closed_by' => $userId,
        ]);
    }
}
