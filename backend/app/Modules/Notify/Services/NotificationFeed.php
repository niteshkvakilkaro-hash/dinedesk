<?php

namespace App\Modules\Notify\Services;

use App\Models\User;
use App\Modules\Hotel\Notifications\HotelForStaff;
use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\Notifications\NewOrderForStaff;
use App\Modules\Reservations\Models\Reservation;
use App\Modules\Reservations\Notifications\NewReservationForStaff;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Collection;

/**
 * The dashboard bell: this person's latest staff alerts in this business (new orders,
 * table bookings, stays, banquet enquiries and room requests), each written with the same
 * title and text as the push alert on their phone. An alert whose order or booking has
 * since been deleted is left out.
 */
final class NotificationFeed
{
    /** Kinds of stored notification the bell lists. */
    public const TYPES = [NewOrderForStaff::class, NewReservationForStaff::class, HotelForStaff::class];

    public function query(User $user, int $tenantId)
    {
        return $user->notifications()
            ->where('data->tenant_id', $tenantId)
            ->whereIn('type', self::TYPES);
    }

    /** @return array{items: list<array<string, mixed>>, unread: int} */
    public function latest(User $user, int $tenantId, int $limit = 30): array
    {
        $rows = $this->query($user, $tenantId)->latest()->limit($limit)->get();

        $orders = $this->load($rows, NewOrderForStaff::class, 'order_id', Order::class);
        $bookings = $this->load($rows, NewReservationForStaff::class, 'reservation_id', Reservation::class);

        $items = $rows->map(function (DatabaseNotification $n) use ($user, $orders, $bookings) {
            $alert = match ($n->type) {
                NewOrderForStaff::class => ($o = $orders->get($n->data['order_id'] ?? 0)) ? new NewOrderForStaff($o) : null,
                NewReservationForStaff::class => ($r = $bookings->get($n->data['reservation_id'] ?? 0)) ? new NewReservationForStaff($r) : null,
                HotelForStaff::class => new HotelForStaff($n->data),
                default => null,
            };
            if (! $alert) {
                return null;
            }
            $push = $alert->toWebPush($user);

            return [
                'id' => $n->id,
                'kind' => match ($n->type) {
                    NewOrderForStaff::class => 'order',
                    NewReservationForStaff::class => 'reservation',
                    default => (string) ($n->data['kind'] ?? 'stay'),
                },
                'title' => $push['title'],
                'body' => $push['body'],
                'url' => $push['url'],
                'read' => $n->read_at !== null,
                'created_at' => $n->created_at?->toIso8601String(),
            ];
        })->filter()->values()->all();

        return ['items' => $items, 'unread' => $this->query($user, $tenantId)->whereNull('read_at')->count()];
    }

    private function load(Collection $rows, string $type, string $key, string $model): Collection
    {
        $ids = $rows->where('type', $type)->map(fn ($n) => $n->data[$key] ?? null)->filter()->unique()->values();

        return $ids->isEmpty() ? collect() : $model::whereIn('id', $ids)->get()->keyBy('id');
    }
}
