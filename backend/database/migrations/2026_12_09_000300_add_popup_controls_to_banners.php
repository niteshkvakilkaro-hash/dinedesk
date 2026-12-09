<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Pop-up controls for website banners: a dish photo, when and how often it shows, on which pages,
 * what kind it is (offer, welcome, cart reminder), and how many saw it and tapped it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('banners', function (Blueprint $table) {
            $table->string('kind', 12)->default('offer')->after('placement');
            $table->foreignId('menu_item_id')->nullable()->after('coupon_code')->constrained('menu_items')->nullOnDelete();
            $table->unsignedSmallInteger('delay_seconds')->default(4)->after('menu_item_id');
            $table->string('frequency', 10)->default('session')->after('delay_seconds');
            $table->json('pages')->nullable()->after('frequency');
            $table->unsignedInteger('views')->default(0)->after('pages');
            $table->unsignedInteger('clicks')->default(0)->after('views');
        });
    }

    public function down(): void
    {
        Schema::table('banners', function (Blueprint $table) {
            $table->dropConstrainedForeignId('menu_item_id');
            $table->dropColumn(['kind', 'delay_seconds', 'frequency', 'pages', 'views', 'clicks']);
        });
    }
};
