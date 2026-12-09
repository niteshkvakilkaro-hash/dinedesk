<?php

namespace Tests\Feature\Notify;

use App\Modules\Hotel\Notifications\HotelForStaff;
use App\Modules\Reservations\Services\ReservationSettings;
use Tests\Feature\Ordering\OrderingTestCase;

/** The dashboard bell: the person's latest order, booking and hotel alerts in this business. */
class NotificationFeedTest extends OrderingTestCase
{
    public function test_bell_lists_new_alerts_and_marks_them_seen(): void
    {
        $owner = $this->ownerOf($this->tenant);
        $this->asTenant(fn () => app(ReservationSettings::class)->save(array_replace(app(ReservationSettings::class)->get(), ['enabled' => true, 'default_capacity' => 6])));

        $this->withServerVariables(['REMOTE_ADDR' => '10.7.7.1'])->postJson('/api/v1/site/reservations', [
            'date' => '2026-11-11', 'time' => '19:00', 'party_size' => 4, 'name' => 'Meera Joshi', 'phone' => '98765 43210',
        ], $this->site())->assertCreated();
        $owner->notify(new HotelForStaff(['tenant_id' => $this->tenant->id, 'kind' => 'room_request', 'room' => '204', 'type' => 'towels', 'request_id' => 1]));

        // Someone else's business: never in this bell.
        $other = $this->business('Other Cafe');
        $owner->notify(new HotelForStaff(['tenant_id' => $other->id, 'kind' => 'room_request', 'room' => '9', 'type' => 'towels', 'request_id' => 2]));

        $res = $this->actingAsUser($owner)->getJson('/api/v1/tenant/alerts/feed')->assertOk()
            ->assertJsonPath('data.unread', 2)->assertJsonCount(2, 'data.items');
        $items = collect($res->json('data.items'));
        $booking = $items->firstWhere('kind', 'reservation');
        $this->assertStringContainsString('Meera Joshi', $booking['title'].' '.$booking['body']);
        $this->assertSame('/dashboard/reservations', $booking['url']);
        $this->assertFalse($booking['read']);
        $this->assertStringContainsString('204', $items->firstWhere('kind', 'room_request')['title']);

        $this->actingAsUser($owner)->postJson('/api/v1/tenant/alerts/feed/read')->assertOk();
        $this->actingAsUser($owner)->getJson('/api/v1/tenant/alerts/feed')
            ->assertJsonPath('data.unread', 0)->assertJsonPath('data.items.0.read', true);
        $this->assertSame(1, $owner->unreadNotifications()->count()); // the other business's alert is untouched
    }
}
