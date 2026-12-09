<?php

namespace App\Modules\Marketing\Models;

use App\Modules\Tenancy\Support\BelongsToTenant;
use App\Modules\Menu\Models\MenuItem;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Scheduled festive offer: top bar, popup or Offers-page card. */
class Banner extends Model
{
    use BelongsToTenant;

    /** Pop-up kinds: an offer, a welcome for first-time visitors, or a reminder when the cart has dishes. */
    public const KINDS = ['offer', 'welcome', 'cart'];

    /** How often one visitor sees a pop-up. */
    public const FREQUENCIES = ['session', 'daily', 'weekly', 'once'];

    /** Website pages a pop-up can be limited to (none = every page). */
    public const PAGES = ['home', 'menu', 'offers', 'reserve', 'rooms'];

    protected $fillable = ['tenant_id', 'placement', 'title', 'title_hi', 'text', 'text_hi', 'cta_label', 'cta_link', 'coupon_code', 'starts_at', 'ends_at', 'is_active', 'sort_order', 'translations', 'kind', 'menu_item_id', 'delay_seconds', 'frequency', 'pages'];

    protected function casts(): array
    {
        return ['starts_at' => 'datetime', 'ends_at' => 'datetime', 'is_active' => 'boolean', 'sort_order' => 'integer', 'translations' => 'array', 'pages' => 'array', 'delay_seconds' => 'integer', 'views' => 'integer', 'clicks' => 'integer'];
    }

    public function menuItem(): BelongsTo
    {
        return $this->belongsTo(MenuItem::class);
    }
}
