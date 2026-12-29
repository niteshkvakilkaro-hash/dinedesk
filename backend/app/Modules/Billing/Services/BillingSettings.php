<?php

namespace App\Modules\Billing\Services;

use App\Modules\Settings\Services\TenantSettings;

/**
 * How bills look, stored in tenant settings ("billing"): the number prefix for this outlet
 * (BLR/2026-27/0001; "INV" when not set), a line under the business name, the thank-you
 * line, terms, and whether the logo is printed. The daily summary e-mail carries the day's
 * Excel when attach_excel is on.
 */
class BillingSettings
{
    public const KEY = 'billing';

    public function __construct(private readonly TenantSettings $settings) {}

    public static function defaults(): array
    {
        return [
            'prefix' => 'INV',
            'header_note' => null,
            'footer_note' => null,
            'terms' => null,
            'show_logo' => true,
            'attach_excel' => true,
        ];
    }

    public static function rules(): array
    {
        return [
            'prefix' => ['required', 'string', 'min:1', 'max:8', 'regex:/^[A-Za-z0-9-]+$/'],
            'header_note' => ['nullable', 'string', 'max:120'],
            'footer_note' => ['nullable', 'string', 'max:160'],
            'terms' => ['nullable', 'string', 'max:500'],
            'show_logo' => ['required', 'boolean'],
            'attach_excel' => ['required', 'boolean'],
        ];
    }

    public function get(): array
    {
        $stored = (array) ($this->settings->get(self::KEY) ?? []);

        return array_merge(self::defaults(), array_intersect_key($stored, self::defaults()));
    }

    public function save(array $data): array
    {
        $clean = array_intersect_key($data, self::defaults());
        $clean['prefix'] = strtoupper($clean['prefix']);
        foreach (['header_note', 'footer_note', 'terms'] as $k) {
            $clean[$k] = isset($clean[$k]) ? (trim(strip_tags((string) $clean[$k])) ?: null) : null;
        }
        $this->settings->set(self::KEY, array_merge($this->get(), $clean));

        return $this->get();
    }

    public function prefix(): string
    {
        return $this->get()['prefix'] ?: 'INV';
    }
}
