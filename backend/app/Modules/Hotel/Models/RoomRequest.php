<?php

namespace App\Modules\Hotel\Models;

use App\Modules\Tenancy\Support\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Something a guest asked for from their room's QR code. */
class RoomRequest extends Model
{
    use BelongsToTenant;

    public const TYPES = ['housekeeping', 'towels', 'water', 'toiletries', 'laundry', 'maintenance', 'pillow', 'blanket', 'wakeup', 'checkout', 'other'];

    public $timestamps = false;

    protected $fillable = ['tenant_id', 'room_id', 'type', 'note', 'created_at', 'resolved_at', 'resolved_by'];

    protected function casts(): array
    {
        return ['created_at' => 'datetime', 'resolved_at' => 'datetime'];
    }

    public function room(): BelongsTo
    {
        return $this->belongsTo(Room::class);
    }
}
