<?php

namespace App\Modules\Billing\Services;

use App\Modules\Billing\Models\CreditNote;
use App\Modules\Billing\Models\Invoice;
use App\Modules\Hotel\Models\FolioPayment;
use App\Modules\Hotel\Models\RoomBooking;
use App\Modules\Ordering\Services\OrderingSettings;
use App\Modules\Ordering\Support\Money;
use App\Modules\Website\Models\ThemeSetting;
use App\Support\AmountInWords;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Storage;
use Intervention\Image\Drivers\Gd\Driver;
use Intervention\Image\ImageManager;
use Throwable;

class BillPresenter
{
    public function present(Invoice $i): array
    {
        $i->loadMissing(['lines', 'payments', 'orders', 'session.table', 'creditNotes']);

        return [
            'id' => $i->id,
            'public_id' => $i->public_id,
            'number' => $i->number,
            'kind' => $i->kind,
            'status' => $i->status,
            'seller' => $i->seller,
            'buyer' => $i->buyer,
            'table' => $i->session?->table?->label,
            'orders' => $i->orders->map(fn ($o) => ['id' => $o->id, 'number' => $o->number, 'type' => $o->type])->values(),
            'lines' => $i->lines->map(fn ($l) => [
                'description' => $l->description, 'sac' => $l->sac, 'quantity' => $l->quantity, 'unit_price' => $l->unit_price,
                'discount' => $l->discount, 'taxable_value' => $l->taxable_value, 'tax_rate' => $l->tax_rate,
                'cgst' => $l->cgst, 'sgst' => $l->sgst, 'total' => $l->total,
            ])->values(),
            'items_total' => $i->items_total,
            'discount' => $i->discount,
            'discount_reason' => $i->discount_reason,
            'taxable_value' => $i->taxable_value,
            'cgst' => $i->cgst,
            'sgst' => $i->sgst,
            'charges' => $i->charges,
            'round_off' => $i->round_off,
            'total' => $i->total,
            'paid' => $i->paid,
            'due' => Money::toRupees(Money::toPaise($i->total) - Money::toPaise($i->paid)),
            'credited' => $i->credited,
            'refundable' => $i->status === 'paid' ? Money::toRupees(Money::toPaise($i->total) - Money::toPaise($i->credited)) : '0.00',
            'credit_notes' => $i->creditNotes->map(fn (CreditNote $n) => ['id' => $n->id, 'number' => $n->number, 'total' => $n->total, 'mode' => $n->mode, 'reason' => $n->reason, 'issued_at' => $n->issued_at->toIso8601String()])->values(),
            'printed' => $i->print_count,
            'locked' => app(Billing::class)->isLocked($i->financial_year),
            'payments' => $i->payments->map(fn ($p) => ['mode' => $p->mode, 'amount' => $p->amount, 'reference' => $p->reference, 'received_at' => $p->received_at->toIso8601String()])->values(),
            'prices_include_tax' => $i->prices_include_tax,
            'void_reason' => $i->void_reason,
            'issued_at' => $i->issued_at->toIso8601String(),
            'business_date' => $i->business_date->format('Y-m-d'),
            'amount_in_words' => AmountInWords::rupees(Money::toPaise($i->total)),
            // The restaurant's UPI ID, so the counter can show a QR for the amount due.
            'upi' => $this->upi($i->seller['name'] ?? ''),
        ];
    }

    private function upi(string $seller): ?array
    {
        $u = app(OrderingSettings::class)->get()['upi'];

        return $u['vpa'] ? ['vpa' => $u['vpa'], 'payee' => $u['payee'] ?: $seller] : null;
    }

    /** @param  bool  $duplicate  printed before: marked DUPLICATE */
    public function pdf(Invoice $i, string $timezone, bool $demo, bool $duplicate = false): \Barryvdh\DomPDF\PDF
    {
        $i->loadMissing(['lines', 'payments', 'orders', 'session.table', 'creditNotes']);
        // A hotel check-out bill: the stay, and the money as it came in (advance, payments, refunds).
        $stay = $i->room_booking_id ? RoomBooking::with(['room', 'type'])->find($i->room_booking_id) : null;
        $paid = $stay
            ? FolioPayment::where('room_booking_id', $stay->id)->orderBy('id')->get()
                ->map(fn ($p) => [($p->kind === 'refund' ? 'Refunded' : ($p->kind === 'advance' ? 'Advance' : 'Paid')).' · '.strtoupper($p->mode).($p->reference && $p->mode !== 'online' ? ' · '.$p->reference : ''), ($p->kind === 'refund' ? '−' : '').number_format((float) $p->amount, 2)])
            : $i->payments->map(fn ($p) => ['Paid · '.strtoupper($p->mode).($p->reference && $p->mode !== 'online' ? ' · '.$p->reference : ''), number_format((float) $p->amount, 2)]);

        return Pdf::loadView('pdf.invoice', [
            'stay' => $stay ? sprintf('%s%s · %s – %s · %d night%s · booking %s', $stay->type->name, $stay->room ? ", room {$stay->room->number}" : '', $stay->check_in->format('d M Y'), $stay->check_out->format('d M Y'), $stay->nights, $stay->nights === 1 ? '' : 's', $stay->code) : null,
            'paid' => $paid,
            'invoice' => $i,
            'duplicate' => $duplicate,
            'logo' => app(BillingSettings::class)->get()['show_logo'] ? $this->logo() : null,
            'notes' => $i->creditNotes->pluck('number')->all(),
            'demo' => $demo,
            'issued' => CarbonImmutable::parse($i->issued_at)->setTimezone($timezone)->format('d M Y, g:i A'),
            'table' => $i->session?->table?->label,
            'orders' => $i->orders->pluck('number')->all(),
            'words' => AmountInWords::rupees(Money::toPaise($i->total)),
            'money' => fn ($v) => number_format((float) $v, 2),
        ])->setPaper('a4')->setOption('isFontSubsettingEnabled', true);
    }

    public function creditNotePdf(CreditNote $n, string $timezone, bool $demo): \Barryvdh\DomPDF\PDF
    {
        $invoice = $n->invoice;

        return Pdf::loadView('pdf.credit-note', [
            'note' => $n,
            'invoice' => $invoice,
            'seller' => $invoice->seller,
            'demo' => $demo,
            'issued' => CarbonImmutable::parse($n->issued_at)->setTimezone($timezone)->format('d M Y, g:i A'),
            'words' => AmountInWords::rupees(Money::toPaise($n->total)),
            'money' => fn ($v) => number_format((float) $v, 2),
        ])->setPaper('a4')->setOption('isFontSubsettingEnabled', true);
    }

    /** The website logo as a small PNG data URI (the PDF renderer reads no WebP or remote files). */
    private function logo(): ?string
    {
        $stored = ThemeSetting::query()->value('logo');
        $stored = is_string($stored) ? json_decode($stored, true) : $stored;
        if (! $stored || empty($stored['path'])) {
            return null;
        }
        try {
            $disk = Storage::disk('public');
            $file = "{$stored['path']}-{$stored['width']}.webp";
            if (! $disk->exists($file)) {
                return null;
            }
            $image = (new ImageManager(new Driver))->read($disk->get($file))->scaleDown(width: 280);

            return 'data:image/png;base64,'.base64_encode((string) $image->toPng());
        } catch (Throwable) {
            return null;
        }
    }
}
