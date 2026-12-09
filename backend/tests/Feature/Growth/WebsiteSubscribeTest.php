<?php

namespace Tests\Feature\Growth;

use App\Modules\Ordering\Models\Customer;
use Tests\Feature\Ordering\OrderingTestCase;

/** "Get offers on WhatsApp" on the website: the guest joins the customer list with consent. */
class WebsiteSubscribeTest extends OrderingTestCase
{
    public function test_a_guest_joins_the_offers_list_once(): void
    {
        $this->postJson('/api/v1/site/subscribe', ['name' => 'Asha', 'phone' => '12'], $this->site())->assertStatus(422)->assertJsonValidationErrors('phone');
        $this->postJson('/api/v1/site/subscribe', ['name' => '<i>Asha</i> Verma', 'phone' => '98290 11111'], $this->site())->assertOk();
        $this->postJson('/api/v1/site/subscribe', ['name' => 'Someone Else', 'phone' => '+91 9829011111'], $this->site())->assertOk();

        $c = $this->asTenant(fn () => Customer::sole());
        $this->assertSame(['Asha Verma', '+919829011111', true, ['website']], [$c->name, $c->phone, $c->marketing_opt_in, $c->tags]);
        $this->assertNotNull($c->marketing_opt_in_at);
    }
}
