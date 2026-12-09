<?php

namespace App\Modules\Reservations\Notifications;

use App\Modules\Notify\Support\FcmChannel;
use App\Modules\Notify\Support\StaffText;
use App\Modules\Reservations\Models\Reservation;
use Illuminate\Notifications\Notification;

/** In-app alert for staff who manage reservations (the dashboard polls and plays a sound). */
class NewReservationForStaff extends Notification
{
    public function __construct(public readonly Reservation $reservation) {}

    public function via(object $notifiable): array
    {
        return ['database', 'webpush', ...FcmChannel::for($notifiable)];
    }

    /** The same alert in the NikoBite Android app; rings (channel "orders"). */
    public function toFcm(object $notifiable): array
    {
        return $this->toWebPush($notifiable) + ['kind' => 'reservation', 'channel' => 'orders'];
    }

    public function toWebPush(object $notifiable): array
    {
        $r = $this->reservation;
        $t = StaffText::for($notifiable);

        return [
            'title' => $t('reservation.title', ['name' => $r->name]),
            'body' => $t('reservation.body', ['count' => $r->party_size, 'date' => $t->date($r->date->format('Y-m-d')), 'time' => $r->time, 'code' => $r->code])
                .($r->occasion ? ' · '.$t("reservation.occasion.{$r->occasion}") : ''),
            'url' => '/dashboard/reservations',
            'tag' => "reservation-{$r->id}",
        ];
    }

    public function toArray(object $notifiable): array
    {
        $r = $this->reservation;

        return [
            'tenant_id' => $r->tenant_id,
            'kind' => 'reservation',
            'reservation_id' => $r->id,
            'code' => $r->code,
            'name' => $r->name,
            'party_size' => $r->party_size,
            'date' => $r->date->format('Y-m-d'),
            'time' => $r->time,
            'status' => $r->status,
        ];
    }
}
