<?php

use App\Http\Controllers\CartController;
use App\Http\Controllers\CheckoutController;
use App\Http\Controllers\CollectionController;
use App\Http\Controllers\CommercePageController;
use App\Http\Controllers\HomeController;
use App\Http\Controllers\ProductController;
use App\Http\Controllers\ShopController;
use Illuminate\Support\Facades\Route;

Route::get('/', HomeController::class)->name('home');
Route::get('/shop', ShopController::class)->name('shop');
Route::get('/products/{slug}', [ProductController::class, 'show'])->name('products.show');
Route::get('/collections', [CollectionController::class, 'index'])->name('collections.index');
Route::get('/collections/{slug}', [CollectionController::class, 'show'])->name('collections.show');
// Session locks coordinate same-browser requests; DB row locks/constraints remain authoritative.
// Five seconds bounds queueing well below each request's client deadline; 45s is only a lease.
Route::get('/cart', [CartController::class, 'show'])->block(45, 5)->name('cart.show');
Route::get('/bag', [CommercePageController::class, 'bag'])->name('bag');
Route::get('/checkout', [CommercePageController::class, 'checkout'])->name('checkout');
Route::post('/cart/quote', [CartController::class, 'quote'])->block(45, 5)->name('cart.quote');
// Serialize same-session mutations so first-cart creation and established-cart row locks share one boundary.
Route::post('/cart/items', [CartController::class, 'store'])->block(45, 5)->name('cart.items.store');
Route::patch('/cart/items/{item}', [CartController::class, 'update'])->whereNumber('item')->block(45, 5)->name('cart.items.update');
Route::delete('/cart/items/{item}', [CartController::class, 'destroy'])->whereNumber('item')->block(45, 5)->name('cart.items.destroy');
Route::post('/checkout/orders', [CheckoutController::class, 'store'])->block(45, 5)->name('checkout.orders.store');
// Reconciliation must be able to observe a durable processing attempt while POST is active.
Route::get('/checkout/orders/attempts/{key}', [CheckoutController::class, 'reconcile'])->withoutBlocking()->name('checkout.orders.reconcile');
