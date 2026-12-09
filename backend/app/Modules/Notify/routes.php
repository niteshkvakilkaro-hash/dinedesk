<?php

use App\Modules\Notify\Http\Controllers\DeviceController;
use App\Modules\Notify\Http\Controllers\InAppAlertController;
use App\Modules\Notify\Http\Controllers\PushController;
use Illuminate\Support\Facades\Route;

// Push alerts on staff phones / browsers (each person's own devices).
Route::middleware(['auth:sanctum', 'tenant.user', 'throttle:api'])->prefix('tenant/push')->group(function () {
    Route::get('/', [PushController::class, 'show']);
    Route::post('subscribe', [PushController::class, 'subscribe']);
    Route::post('unsubscribe', [PushController::class, 'unsubscribe']);
    Route::post('test', [PushController::class, 'test'])->middleware('throttle:otp-send');
});

// In-app alerts on the dashboard (each person's own). Dismissing works while read-only too.
Route::middleware(['auth:sanctum', 'tenant.user', 'throttle:api'])->prefix('tenant/alerts')->group(function () {
    Route::get('/', [InAppAlertController::class, 'index']);
    Route::get('feed', [InAppAlertController::class, 'feed']);
    Route::post('feed/read', [InAppAlertController::class, 'readAll']);
    Route::post('{id}/read', [InAppAlertController::class, 'read'])->whereUuid('id')->name('saas.alerts.read');
});

// Phones with the NikoBite Android app (Firebase notifications): anyone signed in, own devices only.
Route::middleware(['auth:sanctum', 'throttle:api'])->prefix('devices')->group(function () {
    Route::post('/', [DeviceController::class, 'store']);
    Route::delete('{token}', [DeviceController::class, 'destroy'])->where('token', '[A-Za-z0-9_:.\-]{1,512}');
});
