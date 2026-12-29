<?php

namespace App\Modules\Billing\Models;

use App\Modules\Tenancy\Support\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Money given back against a paid bill: CN/2026-27/0001. Reduces that month's GST. */
class CreditNote extends Model
{
    use BelongsToTenant, HasUlids;

    public const MODES = ['cash', 'upi', 'card', 'other'];

    protected $fillable = [
        'tenant_id', 'invoice_id', 'number', 'financial_year', 'sequence', 'reason', 'mode', 'reference',
        'taxable_value', 'cgst', 'sgst', 'other', 'total', 'rates', 'created_by', 'issued_at', 'business_date',
    ];

    protected function casts(): array
    {
        return [
            'taxable_value' => 'decimal:2',
            'cgst' => 'decimal:2',
            'sgst' => 'decimal:2',
            'other' => 'decimal:2',
            'total' => 'decimal:2',
            'rates' => 'array',
            'issued_at' => 'datetime',
            'business_date' => 'date:Y-m-d',
            'sequence' => 'integer',
        ];
    }

    public function uniqueIds(): array
    {
        return ['public_id'];
    }

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class);
    }
}
