<?php

namespace App\Modules\Hotel\Services;

use App\Models\User;
use App\Modules\Hotel\Models\Room;
use App\Modules\Hotel\Models\RoomBooking;
use App\Modules\Hotel\Models\RoomRequest;
use App\Modules\Hotel\Notifications\StayNotifier;
use App\Modules\Tenancy\Support\TenantContext;
use App\Support\ApiException;
use App\Support\Realtime\Live;

/** Guest requests from the room QR: one open request per kind (asking twice doesn't ring twice). */
class RoomRequests
{
    /** A repeat of the same request within this many minutes is the same request. */
    public const DEDUPE_MINUTES = 15;

    public function __construct(private readonly TenantContext $context) {}

    public function resolveRoom(string $token): Room
    {
        $room = Room::where('qr_token', $token)->where('is_active', true)->first();
        if (! $room) {
            throw new ApiException('This room QR code is not active. Please call reception.', 404, 'room_not_found');
        }

        return $room;
    }

    public function create(Room $room, string $type, ?string $note): RoomRequest
    {
        if (! RoomBooking::where('room_id', $room->id)->where('status', 'checked_in')->exists()) {
            throw new ApiException('Requests open once you have checked in. Please call reception.', 422, 'not_checked_in');
        }
        $open = RoomRequest::where('room_id', $room->id)->where('type', $type)->whereNull('resolved_at')
            ->where('created_at', '>', now()->subMinutes(self::DEDUPE_MINUTES))->first();
        if ($open) {
            return $open;
        }
        $request = RoomRequest::create([
            'room_id' => $room->id,
            'type' => $type,
            'note' => $note !== null && trim($note) !== '' ? mb_substr(strip_tags(trim($note)), 0, 200) : null,
            'created_at' => now(),
        ]);
        $tenant = $this->context->require();
        StayNotifier::staff($tenant, ['kind' => 'room_request', 'room' => $room->number, 'type' => $type, 'note' => $request->note, 'request_id' => $request->id]);
        Live::emit($tenant->id, 'hotel', 'room.request', ['id' => $request->id]);

        return $request;
    }

    /** Open requests (last 24 hours) for this room, by kind: what the guest sees as "on the way". */
    public function openFor(Room $room): array
    {
        return RoomRequest::where('room_id', $room->id)->whereNull('resolved_at')->where('created_at', '>', now()->subDay())
            ->pluck('type')->unique()->values()->all();
    }

    /** Open requests for the front desk, oldest first. */
    public function open(): array
    {
        return RoomRequest::with('room:id,number')->whereNull('resolved_at')->where('created_at', '>', now()->subDay())
            ->orderBy('id')->get()
            ->map(fn (RoomRequest $r) => ['id' => $r->id, 'room' => $r->room?->number, 'type' => $r->type, 'note' => $r->note, 'created_at' => $r->created_at?->toIso8601String()])
            ->values()->all();
    }

    public function resolve(int $id, User $by): void
    {
        $r = RoomRequest::findOrFail($id);
        if (! $r->resolved_at) {
            $r->update(['resolved_at' => now(), 'resolved_by' => $by->id]);
            Live::emit($r->tenant_id, 'hotel', 'room.request', ['id' => $r->id]);
        }
    }
}
