<?php

namespace App\Modules\Billing\Models;

use App\Models\User;
use App\Modules\Tenancy\Support\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A closed financial year: its bills can no longer be paid, cancelled or changed. */
class YearLock extends Model
{
    use BelongsToTenant;

    protected $fillable = ['tenant_id', 'financial_year', 'locked_by'];

    public function lockedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'locked_by');
    }
}
