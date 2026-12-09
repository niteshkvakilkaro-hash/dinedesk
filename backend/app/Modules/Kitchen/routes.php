<?php

use App\Modules\Kitchen\Http\Controllers\KitchenController;
use Illuminate\Support\Facades\Route;

// Kitchen Display System
Route::middleware(['auth:sanctum', 'tenant.user', 'throttle:api', 'feature:kds', 'tenant.can:kot.update'])->prefix('tenant/kitchen')->group(function () {
    Route::get('tickets', [KitchenController::class, 'index']);
    Route::post('tickets/{id}/status', [KitchenController::class, 'move'])->whereNumber('id');
    Route::post('items/{id}/toggle', [KitchenController::class, 'toggleItem'])->whereNumber('id');
});

// The pass: waiters see food the kitchen has marked ready and mark it served (no kitchen screen rights needed).
Route::middleware(['auth:sanctum', 'tenant.user', 'throttle:api', 'feature:kds', 'tenant.can:tables.manage'])->prefix('tenant/kitchen/pass')->group(function () {
    Route::get('/', [KitchenController::class, 'pass']);
    Route::post('{id}/served', [KitchenController::class, 'served'])->whereNumber('id');
});
