<?php

use App\Modules\Billing\Http\Controllers\AppOrdersController;
use App\Modules\Billing\Http\Controllers\BillingController;
use App\Modules\Billing\Http\Controllers\BillsRegisterController;
use App\Modules\Billing\Http\Controllers\DayEndController;
use App\Modules\Billing\Http\Controllers\GstController;
use App\Modules\Billing\Http\Controllers\OfflinePosController;
use App\Modules\Billing\Http\Controllers\YearController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'tenant.user', 'throttle:api'])->prefix('tenant')->group(function () {
    // Staff orders: the POS and the waiter app both send them to the kitchen.
    Route::middleware('tenant.can:orders.create')->group(function () {
        Route::get('pos/menu', [BillingController::class, 'menu']);
        Route::post('pos/orders', [BillingController::class, 'placeOrder']);
    });

    Route::middleware(['feature:pos', 'tenant.can:pos.use'])->group(function () {
        Route::get('pos/open', [BillingController::class, 'open']);
        // Offline POS: pricing kept on the device, and the sales it saved while offline.
        Route::get('pos/offline-pack', [OfflinePosController::class, 'pack']);
        Route::post('pos/offline-sync', [OfflinePosController::class, 'sync']);
        // Swiggy / Zomato orders entered at the counter.
        Route::post('pos/app-orders', [AppOrdersController::class, 'store']);
        Route::get('bills', [BillingController::class, 'index']);
        Route::post('bills', [BillingController::class, 'store']);
        Route::get('bills/{id}', [BillingController::class, 'show'])->whereNumber('id');
        Route::post('bills/{id}/pay', [BillingController::class, 'pay'])->whereNumber('id');
        Route::post('bills/{id}/void', [BillingController::class, 'void'])->whereNumber('id');
        Route::get('bills/{id}/pdf', [BillsRegisterController::class, 'pdf'])->whereNumber('id');
        Route::post('bills/{id}/printed', [BillsRegisterController::class, 'printed'])->whereNumber('id');
        // The bills register: search and filter every bill, with totals by payment mode.
        Route::get('bills/register', [BillsRegisterController::class, 'index']);
        Route::get('credit-notes', [BillsRegisterController::class, 'creditNotes']);
        Route::get('credit-notes/{id}/pdf', [BillsRegisterController::class, 'creditNotePdf'])->whereNumber('id');
        Route::get('reports/day/xlsx', [BillsRegisterController::class, 'dayExcel']);

        Route::get('reports/day', [DayEndController::class, 'show']);
        Route::post('reports/day/close', [DayEndController::class, 'close']);
        Route::get('reports/day/pdf', [DayEndController::class, 'pdf']);

        // Refunds on paid bills (credit notes): whoever may refund orders.
        Route::post('bills/{id}/refund', [BillsRegisterController::class, 'refund'])->whereNumber('id')->middleware('tenant.can:orders.manage');
    });

    // Bill number prefix, header / footer: the owner.
    Route::middleware('tenant.can:billing.manage')->group(function () {
        Route::get('billing/settings', [BillsRegisterController::class, 'settings']);
        Route::put('billing/settings', [BillsRegisterController::class, 'saveSettings']);
        Route::post('years/{fy}/lock', [YearController::class, 'lock']);
        Route::post('years/{fy}/unlock', [YearController::class, 'unlock']);
    });

    // Financial years and accountant exports: whoever sees the numbers.
    Route::middleware('tenant.can:reports.view')->group(function () {
        Route::get('years', [YearController::class, 'index']);
        Route::get('years/{fy}', [YearController::class, 'show']);
        Route::get('years/{fy}/pdf', [YearController::class, 'pdf']);
        Route::get('bills/export', [BillsRegisterController::class, 'export']);
    });
});

// GST for the month: GSTR-1 sections (CSV) and Tally Prime vouchers (XML), for the CA.
Route::middleware(['auth:sanctum', 'tenant.user', 'throttle:api', 'tenant.can:reports.view'])->prefix('tenant/reports/gst')->group(function () {
    Route::get('/', [GstController::class, 'show']);
    Route::get('export/{section}', [GstController::class, 'export']);
});
