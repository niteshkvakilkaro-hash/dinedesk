<?php

namespace Tests\Feature\Hotel;

use App\Modules\Hotel\Models\Room;
use App\Modules\Hotel\Models\RoomRequest;
use App\Modules\Hotel\Notifications\HotelForStaff;
use Illuminate\Support\Facades\Notification;

/** Guest requests from the room QR (towels, cleaning…) reach the front desk, who mark them done. */
class RoomRequestsTest extends HotelTestCase
{
    public function test_a_checked_in_guest_asks_from_the_room_qr_and_the_front_desk_closes_it(): void
    {
        Notification::fake();
        $token = $this->asTenant(fn () => Room::find($this->rooms['101']->id)->qr_token);
        $ask = fn (array $body) => $this->postJson("/api/v1/site/hotel/rooms/{$token}/requests", $body, $this->site());

        // Nobody checked in yet.
        $ask(['type' => 'towels'])->assertStatus(422)->assertJsonPath('meta.code', 'not_checked_in');
        $this->postJson('/api/v1/site/hotel/rooms/nope/requests', ['type' => 'towels'], $this->site())->assertNotFound();

        $stay = $this->deskBooking(['room_id' => $this->rooms['101']->id]);
        $this->actingAsUser($this->desk)->postJson("/api/v1/tenant/hotel/bookings/{$stay['id']}/check-in", ['id_type' => 'aadhaar', 'id_last4' => '1234'])->assertOk();
        $this->app['auth']->forgetGuards();

        $ask(['type' => 'spa'])->assertStatus(422)->assertJsonValidationErrors('type');
        $ask(['type' => 'towels', 'note' => '<b>Two</b> please'])->assertOk()->assertJsonPath('data.open', ['towels'])->assertJsonPath('message', 'Sent to the front desk.');
        $ask(['type' => 'towels'])->assertOk(); // asking twice is the same request
        $ask(['type' => 'wakeup'])->assertStatus(422)->assertJsonValidationErrors('note'); // needs its time
        $ask(['type' => 'water'])->assertOk()->assertJsonPath('data.open', ['towels', 'water']);
        $this->assertSame(2, $this->asTenant(fn () => RoomRequest::count()));
        $this->assertSame('Two please', $this->asTenant(fn () => RoomRequest::where('type', 'towels')->value('note')));
        Notification::assertSentTo($this->desk, HotelForStaff::class, fn ($n) => $n->data['kind'] === 'room_request' && $n->data['room'] === '101'
            && $n->toWebPush($this->desk)['title'] === 'Room 101 · Fresh towels');
        $this->getJson("/api/v1/site/hotel/rooms/{$token}/requests", $this->site())->assertOk()->assertJsonPath('data.open', ['towels', 'water']);

        // Front desk: the list, then done.
        $list = $this->actingAsUser($this->desk)->getJson('/api/v1/tenant/hotel/requests')->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.room', '101')->assertJsonPath('data.0.type', 'towels');
        $this->postJson("/api/v1/tenant/hotel/requests/{$list->json('data.0.id')}/done")->assertOk()->assertJsonCount(1, 'data');
        $this->app['auth']->forgetGuards();
        $this->getJson("/api/v1/site/hotel/rooms/{$token}/requests", $this->site())->assertJsonPath('data.open', ['water']);

        // A wake-up call carries its time to the front desk.
        Notification::fake();
        $this->withServerVariables(['REMOTE_ADDR' => '10.9.9.9'])->postJson("/api/v1/site/hotel/rooms/{$token}/requests", ['type' => 'wakeup', 'note' => '06:30'], $this->site())->assertOk()->assertJsonPath('data.open', ['water', 'wakeup']);
        Notification::assertSentTo($this->desk, HotelForStaff::class, fn ($n) => $n->toWebPush($this->desk)['title'] === 'Room 101 · Wake-up call' && $n->toWebPush($this->desk)['body'] === '06:30');

        // Kitchen staff can't see the front desk list.
        $this->actingAsUser($this->staff($this->tenant, 'kitchen'))->getJson('/api/v1/tenant/hotel/requests')->assertForbidden();
    }
}
