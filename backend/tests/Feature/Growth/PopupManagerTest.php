<?php

namespace Tests\Feature\Growth;

use Tests\Feature\Operations\OperationsTestCase;

/** Website pop-ups: owner controls (kind, photo, timing, frequency, pages) and the views / clicks report. */
class PopupManagerTest extends OperationsTestCase
{
    public function test_owner_sets_up_a_popup_and_sees_how_it_converts(): void
    {
        $owner = $this->ownerOf($this->tenant);
        $base = ['placement' => 'popup', 'title' => 'Diwali thali', 'cta_link' => '/menu', 'is_active' => true];

        $this->actingAsUser($owner)->postJson('/api/v1/tenant/marketing/banners', $base + ['kind' => 'birthday'])->assertStatus(422)->assertJsonValidationErrors('kind');
        $this->actingAsUser($owner)->postJson('/api/v1/tenant/marketing/banners', $base + ['pages' => ['kitchen']])->assertStatus(422)->assertJsonValidationErrors('pages.0');
        $this->actingAsUser($owner)->postJson('/api/v1/tenant/marketing/banners', $base + ['menu_item_id' => 999999])->assertStatus(422)->assertJsonValidationErrors('menu_item_id');

        $id = $this->actingAsUser($owner)->postJson('/api/v1/tenant/marketing/banners', $base + [
            'kind' => 'welcome', 'menu_item_id' => $this->items['dal']->id, 'delay_seconds' => 8, 'frequency' => 'once', 'pages' => ['home', 'menu', 'home'],
        ])->assertCreated()->assertJsonPath('data.kind', 'welcome')->assertJsonPath('data.pages', ['home', 'menu'])->assertJsonPath('data.click_rate', null)->json('data.id');
        $this->app['auth']->forgetGuards();

        $site = $this->getJson('/api/v1/site', $this->site())->assertOk();
        $popup = collect($site->json('data.growth.banners'))->firstWhere('id', $id);
        $this->assertSame(['welcome', 8, 'once', ['home', 'menu']], [$popup['kind'], $popup['delay_seconds'], $popup['frequency'], $popup['pages']]);
        $this->assertArrayNotHasKey('views', $popup); // counts are for the owner only

        foreach (['view', 'view', 'view', 'view', 'click'] as $e) {
            $this->postJson("/api/v1/site/banners/{$id}/event", ['event' => $e], $this->site())->assertOk();
        }
        $this->postJson("/api/v1/site/banners/{$id}/event", ['event' => 'buy'], $this->site())->assertStatus(422);

        $this->actingAsUser($owner)->getJson('/api/v1/tenant/marketing/banners')
            ->assertJsonPath('data.0.views', 4)->assertJsonPath('data.0.clicks', 1)->assertJsonPath('data.0.click_rate', 25);

        // Switched off: no longer counted.
        $this->actingAsUser($owner)->putJson("/api/v1/tenant/marketing/banners/{$id}", array_replace($base, ['is_active' => false]))->assertOk();
        $this->app['auth']->forgetGuards();
        $this->postJson("/api/v1/site/banners/{$id}/event", ['event' => 'view'], $this->site())->assertNotFound();
    }
}
