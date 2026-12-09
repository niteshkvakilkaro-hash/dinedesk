<?php

namespace App\Modules\Hotel\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Hotel\Models\RoomRequest;
use App\Modules\Hotel\Services\HotelSettings;
use App\Modules\Hotel\Services\RoomRequests;
use App\Support\ApiException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Room QR requests: guests send them (public), the front desk sees and closes them (dashboard). */
class RoomRequestsController extends Controller
{
    public function __construct(private readonly RoomRequests $requests, private readonly HotelSettings $settings) {}

    /** Guest, from the room's QR: what is already on the way. */
    public function status(string $token): JsonResponse
    {
        return $this->ok(['open' => $this->requests->openFor($this->requests->resolveRoom($token))]);
    }

    /** Guest, from the room's QR: ask for something. */
    public function store(Request $request, string $token): JsonResponse
    {
        if (! ($this->settings->get()['room_service'] ?? false)) {
            throw new ApiException('Requests from the room are not open. Please call reception.', 422, 'not_accepting');
        }
        $data = $request->validate([
            'type' => ['required', Rule::in(RoomRequest::TYPES)],
            // A wake-up call needs its time; "other" needs to say what.
            'note' => ['nullable', 'required_if:type,wakeup,other', 'string', 'max:200'],
        ]);
        $room = $this->requests->resolveRoom($token);
        $this->requests->create($room, $data['type'], $data['note'] ?? null);

        return $this->ok(['open' => $this->requests->openFor($room)], 'Sent to the front desk.');
    }

    /** Front desk: open requests. */
    public function index(): JsonResponse
    {
        return $this->ok($this->requests->open());
    }

    public function done(Request $request, int $id): JsonResponse
    {
        $this->requests->resolve($id, $request->user());

        return $this->ok($this->requests->open());
    }
}
