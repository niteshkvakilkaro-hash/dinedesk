<?php

namespace Tests\Feature\Operations;

use App\Modules\Billing\Models\Invoice;
use App\Modules\Reports\Notifications\DailySummaryMessage;
use App\Modules\Reports\Services\DailySummary;
use Carbon\CarbonImmutable;
use Illuminate\Testing\TestResponse;
use ZipArchive;

/** Bills register, credit notes, Excel exports, bill settings, DUPLICATE prints, closing a year. */
class BillsRegisterTest extends OperationsTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(CarbonImmutable::parse('2026-12-10 13:00', 'Asia/Kolkata'));
    }

    /** A paid takeaway bill for $qty naans (₹60 + 5% GST each, ₹10 packaging). */
    private function paidBill(int $qty, string $mode = 'cash', ?array $buyer = null): int
    {
        $orderId = $this->posOrder([$this->naan($qty)])->json('data.id');
        $id = $this->actingAsUser($this->cashier)->postJson('/api/v1/tenant/bills', array_filter(['order_ids' => [$orderId], 'buyer' => $buyer]))->assertCreated()->json('data.id');
        $total = $this->asTenant(fn () => Invoice::find($id)->total);
        $this->actingAsUser($this->cashier)->postJson("/api/v1/tenant/bills/{$id}/pay", ['payments' => [['mode' => $mode, 'amount' => $total, 'reference' => $mode === 'upi' ? 'UTR9' : null]]])->assertOk();

        return $id;
    }

    private function refund(int $id, array $body): TestResponse
    {
        return $this->actingAsUser($this->cashier)->postJson("/api/v1/tenant/bills/{$id}/refund", $body + ['reason' => 'Cold food', 'mode' => 'cash']);
    }

    private function xlsxSheets(string $bytes): array
    {
        $path = tempnam(sys_get_temp_dir(), 'x');
        file_put_contents($path, $bytes);
        $zip = new ZipArchive;
        $this->assertTrue($zip->open($path) === true);
        preg_match_all('/<sheet name="([^"]+)"/', $zip->getFromName('xl/workbook.xml'), $m);
        $first = $zip->getFromName('xl/worksheets/sheet2.xml');
        $zip->close();
        unlink($path);

        return [$m[1], $first];
    }

    public function test_register_filters_searches_and_totals_by_mode(): void
    {
        $a = $this->paidBill(1, 'cash'); // 60 + 3 + 10 = 73
        $b = $this->paidBill(5, 'upi', ['name' => 'Acme Foods', 'phone' => '9876543210']); // 325
        $open = $this->actingAsUser($this->cashier)->postJson('/api/v1/tenant/bills', ['order_ids' => [$this->posOrder([$this->naan()])->json('data.id')]])->json('data.id');

        $r = $this->actingAsUser($this->cashier)->getJson('/api/v1/tenant/bills/register')->assertOk()
            ->assertJsonPath('data.meta.total', 3)->assertJsonPath('data.summary.count', 3)->assertJsonPath('data.summary.unpaid', 1)
            ->assertJsonPath('data.summary.total', '471.00')->assertJsonPath('data.summary.paid', '398.00');
        $this->assertEqualsCanonicalizing([['mode' => 'cash', 'count' => 1, 'amount' => '73.00'], ['mode' => 'upi', 'count' => 1, 'amount' => '325.00']], $r->json('data.summary.by_mode'));
        $this->assertSame([$open, $b, $a], array_column($r->json('data.rows'), 'id'));

        $q = fn (array $p) => $this->actingAsUser($this->cashier)->getJson('/api/v1/tenant/bills/register?'.http_build_query($p))->assertOk();
        $this->assertSame([$b], array_column($q(['q' => 'acme'])->json('data.rows'), 'id'));
        $this->assertSame([$b], array_column($q(['q' => '43210'])->json('data.rows'), 'id'));
        $this->assertSame([$b], array_column($q(['q' => '325'])->json('data.rows'), 'id'));
        $this->assertSame([$a], array_column($q(['mode' => 'cash'])->json('data.rows'), 'id'));
        $this->assertSame([$open], array_column($q(['status' => 'unpaid'])->json('data.rows'), 'id'));
        $this->assertSame([$a, $b, $open], array_column($q(['sort' => 'number', 'dir' => 'asc', 'fy' => '2026-27'])->json('data.rows'), 'id'));
        $this->assertSame([], $q(['from' => '2026-11-01', 'to' => '2026-11-30'])->json('data.rows'));
        // The day list the Day-end page uses keeps working.
        $this->actingAsUser($this->cashier)->getJson('/api/v1/tenant/bills?date=2026-12-10')->assertOk()->assertJsonCount(3, 'data');
    }

    public function test_bill_prefix_header_footer_and_duplicate_prints(): void
    {
        $owner = $this->ownerOf($this->tenant);
        $this->actingAsUser($this->cashier)->getJson('/api/v1/tenant/billing/settings')->assertForbidden();
        $this->actingAsUser($owner)->putJson('/api/v1/tenant/billing/settings', ['prefix' => 'BLR/', 'show_logo' => true, 'attach_excel' => true])->assertStatus(422);
        $this->actingAsUser($owner)->putJson('/api/v1/tenant/billing/settings', [
            'prefix' => 'blr', 'header_note' => 'Pure veg · since 1998', 'footer_note' => 'Thank you, visit again!', 'terms' => 'Prices include service.', 'show_logo' => false, 'attach_excel' => true,
        ])->assertOk()->assertJsonPath('data.prefix', 'BLR')->assertJsonPath('data.next_number', 'BLR/2026-27/0001');

        $id = $this->paidBill(1);
        $bill = $this->actingAsUser($this->cashier)->getJson("/api/v1/tenant/bills/{$id}")->assertOk()
            ->assertJsonPath('data.number', 'BLR/2026-27/0001')->assertJsonPath('data.seller.footer_note', 'Thank you, visit again!')->assertJsonPath('data.printed', 0);

        $this->actingAsUser($this->cashier)->postJson("/api/v1/tenant/bills/{$id}/printed")->assertOk()->assertJsonPath('data.copy', 1);
        $this->actingAsUser($this->cashier)->postJson("/api/v1/tenant/bills/{$id}/printed")->assertOk()->assertJsonPath('data.copy', 2);
        $pdf = $this->actingAsUser($this->cashier)->get("/api/v1/tenant/bills/{$id}/pdf")->assertOk();
        $this->assertStringContainsString('duplicate', $pdf->headers->get('content-disposition'));
    }

    public function test_credit_notes_refund_in_part_then_in_full_and_reduce_gst(): void
    {
        $id = $this->paidBill(5); // taxable 300, CGST 7.50, SGST 7.50, packaging 10 → 325

        $this->refund($id, ['amount' => 400])->assertStatus(422)->assertJsonPath('meta.code', 'refund_too_large');
        $first = $this->refund($id, ['amount' => 100])->assertCreated()
            ->assertJsonPath('data.credit_note.number', 'CN/2026-27/0001')->assertJsonPath('data.credit_note.total', '100.00')
            ->assertJsonPath('data.credit_note.taxable_value', '92.31')->assertJsonPath('data.credit_note.cgst', '2.31')
            ->assertJsonPath('data.bill.credited', '100.00')->assertJsonPath('data.bill.refundable', '225.00');
        // The rest: the two notes add up to the bill exactly.
        $this->refund($id, [])->assertCreated()->assertJsonPath('data.credit_note.number', 'CN/2026-27/0002')
            ->assertJsonPath('data.credit_note.total', '225.00')->assertJsonPath('data.credit_note.taxable_value', '207.69')
            ->assertJsonPath('data.credit_note.cgst', '5.19')->assertJsonPath('data.bill.refundable', '0.00');
        $this->refund($id, [])->assertStatus(422)->assertJsonPath('meta.code', 'already_refunded');
        $this->assertDatabaseHas('audit_logs', ['tenant_id' => $this->tenant->id, 'action' => 'bill.refund']);

        // An unpaid bill can't be refunded.
        $open = $this->actingAsUser($this->cashier)->postJson('/api/v1/tenant/bills', ['order_ids' => [$this->posOrder([$this->naan()])->json('data.id')]])->json('data.id');
        $this->refund($open, [])->assertStatus(422)->assertJsonPath('meta.code', 'not_refundable');

        // Day-end: refunds listed, cash refunds out of the drawer (325 in − 325 back = 0).
        $this->actingAsUser($this->cashier)->getJson('/api/v1/tenant/reports/day?date=2026-12-10')->assertOk()
            ->assertJsonPath('data.refunds.count', 2)->assertJsonPath('data.refunds.total', '325.00')->assertJsonPath('data.cash.refunds', '325.00')
            ->assertJsonPath('data.cash.expected', '0.00');

        // GST for the month: the refunded bill's GST is cancelled out; the open ₹60 bill's ₹1.50 remains.
        $owner = $this->ownerOf($this->tenant);
        $gst = $this->actingAsUser($owner)->getJson('/api/v1/tenant/reports/gst?month=2026-12')->assertOk()
            ->assertJsonPath('data.credit_notes.count', 2)->assertJsonPath('data.credit_notes.tax', '15.00');
        $this->assertSame('1.50', collect($gst->json('data.b2cs'))->firstWhere('rate', 5)['cgst'] ?? null);
        $this->assertCount(2, $gst->json('data.cdn'));
        $csv = $this->actingAsUser($owner)->get('/api/v1/tenant/reports/gst/export/cdn?month=2026-12')->assertOk()->streamedContent();
        $this->assertStringContainsString('CN/2026-27/0001', $csv);
        $tally = $this->actingAsUser($owner)->get('/api/v1/tenant/reports/gst/export/tally?month=2026-12')->assertOk()->streamedContent();
        $this->assertStringContainsString('VCHTYPE="Credit Note"', $tally);

        $note = $this->actingAsUser($this->cashier)->getJson('/api/v1/tenant/credit-notes')->assertOk()->assertJsonCount(2, 'data')->json('data.0.id');
        $pdf = $this->actingAsUser($this->cashier)->get("/api/v1/tenant/credit-notes/{$note}/pdf")->assertOk();
        $this->assertStringStartsWith('%PDF', $pdf->getContent());
    }

    public function test_excel_exports_for_a_day_and_a_range(): void
    {
        $id = $this->paidBill(2);
        $this->refund($id, ['amount' => 50]);

        $day = $this->actingAsUser($this->cashier)->get('/api/v1/tenant/reports/day/xlsx?date=2026-12-10')->assertOk()
            ->assertHeader('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        [$sheets, $bills] = $this->xlsxSheets($day->getContent());
        $this->assertSame(['Summary', 'Bills', 'Payments', 'GST by rate', 'Cancelled', 'Discounts', 'Refunds'], $sheets);
        $this->assertStringContainsString('INV/2026-27/0001', $bills);

        $this->actingAsUser($this->cashier)->get('/api/v1/tenant/bills/export?from=2026-12-01&to=2026-12-31')->assertForbidden();
        $owner = $this->ownerOf($this->tenant);
        $range = $this->actingAsUser($owner)->get('/api/v1/tenant/bills/export?from=2026-12-01&to=2026-12-31')->assertOk();
        [$sheets] = $this->xlsxSheets($range->getContent());
        $this->assertSame(['Day-wise', 'Bills', 'GST by rate', 'Refunds'], $sheets);
        $this->actingAsUser($owner)->getJson('/api/v1/tenant/bills/export?from=2025-01-01&to=2026-12-31')->assertStatus(422);
    }

    public function test_daily_summary_email_carries_the_days_excel(): void
    {
        $this->paidBill(1);
        $owner = $this->ownerOf($this->tenant);
        $owner->update(['email' => 'owner@example.test']);
        $channels = $this->asTenant(fn () => app(DailySummary::class)->send($this->tenant->fresh(), '2026-12-10', ['enabled' => true, 'hour' => 9, 'whatsapp' => false, 'email' => true]));
        $this->assertSame(['mail'], $channels);
        \Illuminate\Support\Facades\Notification::assertSentOnDemand(DailySummaryMessage::class, function (DailySummaryMessage $m) {
            return $m->excel !== null && $m->excel['name'] === 'day-report-2026-12-10.xlsx' && str_starts_with(base64_decode($m->excel['data']), 'PK');
        });
    }

    public function test_closing_a_financial_year_locks_its_bills_and_expenses(): void
    {
        $owner = $this->ownerOf($this->tenant);
        $paid = $this->paidBill(1);
        $open = $this->actingAsUser($this->cashier)->postJson('/api/v1/tenant/bills', ['order_ids' => [$this->posOrder([$this->naan()])->json('data.id')]])->json('data.id');

        $this->actingAsUser($owner)->postJson('/api/v1/tenant/years/2026-27/lock')->assertStatus(422)->assertJsonPath('meta.code', 'year_not_over');
        $this->travelTo(CarbonImmutable::parse('2027-04-05 11:00', 'Asia/Kolkata'));
        $years = $this->actingAsUser($owner)->getJson('/api/v1/tenant/years')->assertOk()->json('data');
        $this->assertSame(['2027-28', '2026-27'], array_column($years, 'year'));
        $this->assertSame([false, true], array_column($years, 'over'));
        $this->actingAsUser($this->cashier)->postJson('/api/v1/tenant/years/2026-27/lock')->assertForbidden();
        $this->actingAsUser($owner)->postJson('/api/v1/tenant/years/2026-27/lock')->assertStatus(422)->assertJsonPath('meta.code', 'unpaid_bills');

        $this->actingAsUser($this->cashier)->postJson("/api/v1/tenant/bills/{$open}/void", ['reason' => 'Wrong order'])->assertOk();
        $this->actingAsUser($owner)->postJson('/api/v1/tenant/finance/expenses', ['date' => '2027-03-20', 'category' => 'rent', 'amount' => 5000, 'payment_mode' => 'upi'])->assertCreated();
        $this->actingAsUser($owner)->postJson('/api/v1/tenant/years/2026-27/lock')->assertOk()->assertJsonPath('data.1.locked', true);

        // Closed: no paying, cancelling or expense changes for that year; refunds go on a new-year credit note.
        $this->actingAsUser($owner)->postJson('/api/v1/tenant/finance/expenses', ['date' => '2027-03-21', 'category' => 'rent', 'amount' => 100, 'payment_mode' => 'cash'])
            ->assertStatus(422)->assertJsonPath('meta.code', 'year_locked');
        $this->actingAsUser($owner)->postJson('/api/v1/tenant/finance/expenses', ['date' => '2027-04-05', 'category' => 'rent', 'amount' => 100, 'payment_mode' => 'cash'])->assertCreated();
        $this->refund($paid, [])->assertCreated()->assertJsonPath('data.credit_note.number', 'CN/2027-28/0001');
        $this->actingAsUser($this->cashier)->getJson("/api/v1/tenant/bills/{$paid}")->assertJsonPath('data.locked', true);

        $s = $this->actingAsUser($owner)->getJson('/api/v1/tenant/years/2026-27')->assertOk()
            ->assertJsonPath('data.locked', true)->assertJsonPath('data.totals.bills', 1)->assertJsonPath('data.totals.total', '73.00')
            ->assertJsonPath('data.totals.expenses', '5000.00')->assertJsonPath('data.first_bill', 'INV/2026-27/0001')->assertJsonPath('data.cancelled', 1);
        $this->assertCount(12, $s->json('data.months'));
        $this->assertSame('Apr 2026', $s->json('data.months.0.label'));
        $pdf = $this->actingAsUser($owner)->get('/api/v1/tenant/years/2026-27/pdf')->assertOk();
        $this->assertStringStartsWith('%PDF', $pdf->getContent());
        $this->actingAsUser($owner)->getJson('/api/v1/tenant/years/2026-28')->assertNotFound();

        $this->actingAsUser($owner)->postJson('/api/v1/tenant/years/2026-27/unlock', ['reason' => 'CA asked for a fix'])->assertOk()->assertJsonPath('data.1.locked', false);
        $this->assertDatabaseHas('audit_logs', ['tenant_id' => $this->tenant->id, 'action' => 'year.unlocked']);
    }
}
