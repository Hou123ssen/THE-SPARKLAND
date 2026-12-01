<?php

namespace Tests\Feature;

use App\Models\Cart;
use App\Models\CheckoutAttempt;
use App\Models\Collection;
use App\Models\Coupon;
use App\Models\InventoryLevel;
use App\Models\InventoryLocation;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Price;
use App\Models\Product;
use App\Models\ProductOption;
use App\Models\ProductVariant;
use App\Models\ShippingRate;
use App\Models\Sku;
use App\Services\CartService;
use App\Services\CheckoutAttemptService;
use App\Services\InventoryReservationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

class CheckoutOrderTest extends TestCase
{
    use RefreshDatabase;

    public function test_guest_can_place_cod_order_and_convert_cart(): void
    {
        [$product, $variant, $sku] = $this->sellableSku(stock: 5);
        $this->addToCart($sku, 2);

        $response = $this->submitOrder($this->checkoutInput());

        $response->assertCreated()
            ->assertJsonPath('order.status', Order::STATUS_PENDING)
            ->assertJsonPath('order.payment_status', Order::PAYMENT_PENDING)
            ->assertJsonPath('order.payment_method', Order::PAYMENT_METHOD_COD)
            ->assertJsonPath('order.currency', 'MAD')
            ->assertJsonPath('order.merchandise_subtotal.amount_minor', 20000)
            ->assertJsonPath('order.shipping.amount_minor', 3000)
            ->assertJsonPath('order.total.amount_minor', 23000)
            ->assertJsonPath('order.items.0.quantity', 2);

        $order = Order::query()->firstOrFail();
        $this->assertDatabaseHas('carts', ['id' => $order->cart_id, 'status' => Cart::STATUS_CONVERTED]);
        $this->assertDatabaseHas('order_items', ['order_id' => $order->id, 'sku_id' => $sku->id, 'sku_code' => $sku->sku]);
        $this->assertFalse($this->app['session']->has(CartService::SESSION_KEY));
        $this->assertSame($product->name, $order->items->first()->product_name);
        $this->assertSame($variant->name, $order->items->first()->variant_name);
    }

    public function test_browser_cannot_control_authoritative_order_fields(): void
    {
        [, , $sku] = $this->sellableSku();
        $this->addToCart($sku);

        $this->submitOrder(array_merge($this->checkoutInput(), [
            'total_minor' => 1,
            'currency' => 'EUR',
            'status' => Order::STATUS_CONFIRMED,
            'payment_status' => Order::PAYMENT_PAID,
            'order_number' => 'FAKE',
            'user_id' => 99,
        ]))->assertUnprocessable();

        $this->assertDatabaseCount('orders', 0);
    }

    public function test_price_and_shipping_are_recomputed_at_order_time(): void
    {
        [, , $sku] = $this->sellableSku(price: 10000);
        $this->addToCart($sku);
        $sku->prices()->firstOrFail()->update(['amount_minor' => 12000]);
        ShippingRate::query()->where('currency', 'MAD')->update(['amount_minor' => 4500]);

        $this->submitOrder($this->checkoutInput())
            ->assertCreated()
            ->assertJsonPath('order.merchandise_subtotal.amount_minor', 12000)
            ->assertJsonPath('order.shipping.amount_minor', 4500)
            ->assertJsonPath('order.total.amount_minor', 16500);
    }

    public function test_order_item_line_totals_sum_to_authoritative_merchandise_subtotal(): void
    {
        [, , $firstSku] = $this->sellableSku(price: 10000);
        [, , $secondSku] = $this->sellableSku(price: 7000);
        $this->addToCart($firstSku);
        $this->addToCart($secondSku, 2);

        $this->submitOrder($this->checkoutInput())->assertCreated();

        $order = Order::query()->with('items')->firstOrFail();
        $this->assertSame($order->merchandise_subtotal_minor, $order->items->sum('line_total_minor'));
    }

    public function test_coupon_expiry_before_order_is_rejected_without_mutation(): void
    {
        [, , $sku] = $this->sellableSku();
        $this->addToCart($sku);
        Coupon::create(['code' => 'SAVE', 'type' => Coupon::TYPE_FIXED, 'currency' => 'MAD', 'fixed_amount_minor' => 500, 'ends_at' => now()->subMinute()]);

        $this->submitOrder(array_merge($this->checkoutInput(), ['coupon_code' => 'SAVE']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('coupon_code');
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseHas('carts', ['status' => Cart::STATUS_ACTIVE]);
    }

    public function test_stock_drift_rejects_quote_and_order_without_reservation(): void
    {
        [, , $sku] = $this->sellableSku(stock: 5);
        $this->addToCart($sku, 4);
        $sku->inventoryLevels()->update(['on_hand' => 1]);

        $this->getJson('/cart')->assertJsonPath('cart.items.0.can_purchase', false)->assertJsonPath('cart.merchandise_subtotal', null);
        $this->postJson('/cart/quote', ['country_code' => 'MA'])->assertUnprocessable();
        $this->submitOrder($this->checkoutInput())->assertUnprocessable();
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseHas('inventory_levels', ['sku_id' => $sku->id, 'reserved' => 0]);
    }

    public function test_inactive_product_is_rejected_at_order_time(): void
    {
        [$product, , $sku] = $this->sellableSku();
        $this->addToCart($sku);
        $product->update(['is_active' => false]);

        $this->submitOrder($this->checkoutInput())->assertUnprocessable();
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_inactive_variant_is_rejected_at_order_time(): void
    {
        [, $variant, $sku] = $this->sellableSku();
        $this->addToCart($sku);
        $variant->update(['is_active' => false]);
        $this->submitOrder($this->checkoutInput())->assertUnprocessable();

        $this->assertDatabaseCount('orders', 0);
    }

    public function test_inactive_sku_is_rejected_at_order_time(): void
    {
        [, , $sku] = $this->sellableSku();
        $this->addToCart($sku);
        $sku->update(['status' => Sku::STATUS_INACTIVE]);

        $this->submitOrder($this->checkoutInput())->assertUnprocessable();
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_invalid_required_option_combination_is_rejected_at_order_time(): void
    {
        [$product, , $sku] = $this->sellableSku();
        $this->addToCart($sku);
        ProductOption::create(['product_id' => $product->id, 'name' => 'Finish', 'code' => 'finish', 'is_required' => true]);

        $this->submitOrder($this->checkoutInput())->assertUnprocessable();
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_successful_order_reserves_deterministically_without_decrementing_on_hand(): void
    {
        [, , $sku] = $this->sellableSku(stock: 0);
        $first = InventoryLocation::create(['code' => 'A-'.uniqid(), 'name' => 'A', 'is_active' => true]);
        $second = InventoryLocation::create(['code' => 'B-'.uniqid(), 'name' => 'B', 'is_active' => true]);
        $levelOne = InventoryLevel::create(['sku_id' => $sku->id, 'inventory_location_id' => $first->id, 'on_hand' => 2, 'reserved' => 0]);
        $levelTwo = InventoryLevel::create(['sku_id' => $sku->id, 'inventory_location_id' => $second->id, 'on_hand' => 3, 'reserved' => 0]);
        $this->addToCart($sku, 4);

        $this->submitOrder($this->checkoutInput())->assertCreated();

        $this->assertDatabaseHas('inventory_levels', ['id' => $levelOne->id, 'on_hand' => 2, 'reserved' => 2]);
        $this->assertDatabaseHas('inventory_levels', ['id' => $levelTwo->id, 'on_hand' => 3, 'reserved' => 2]);
    }

    public function test_inactive_locations_do_not_supply_stock(): void
    {
        [, , $sku] = $this->sellableSku(stock: 5);
        $this->addToCart($sku);
        InventoryLocation::query()->update(['is_active' => false]);

        $this->submitOrder($this->checkoutInput())->assertUnprocessable();
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_insufficient_multi_item_stock_rolls_back_earlier_reservation(): void
    {
        [, , $firstSku] = $this->sellableSku(stock: 2);
        [, , $secondSku] = $this->sellableSku(stock: 2);
        $this->addToCart($firstSku);
        $this->addToCart($secondSku, 2);
        InventoryLevel::query()->where('sku_id', $secondSku->id)->update(['on_hand' => 1]);

        $this->submitOrder($this->checkoutInput())->assertUnprocessable();
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseHas('inventory_levels', ['sku_id' => $firstSku->id, 'reserved' => 0]);
        $this->assertDatabaseHas('inventory_levels', ['sku_id' => $secondSku->id, 'reserved' => 0]);
        $this->assertDatabaseHas('carts', ['status' => Cart::STATUS_ACTIVE]);
    }

    public function test_reservation_failure_after_first_write_rolls_back_everything(): void
    {
        [, , $firstSku] = $this->sellableSku(stock: 2);
        [, , $secondSku] = $this->sellableSku(stock: 2);
        $this->addToCart($secondSku);
        $this->addToCart($firstSku);

        $delegate = app(InventoryReservationService::class);
        $spy = new class($delegate) extends InventoryReservationService
        {
            public array $skuIds = [];

            public function __construct(private readonly InventoryReservationService $delegate) {}

            public function reserve(Sku $sku, int $quantity): void
            {
                $this->skuIds[] = $sku->id;
                if (count($this->skuIds) === 2) {
                    throw ValidationException::withMessages(['cart' => 'Simulated reservation failure.']);
                }
                $this->delegate->reserve($sku, $quantity);
            }
        };
        $this->app->instance(InventoryReservationService::class, $spy);

        $this->submitOrder($this->checkoutInput())->assertUnprocessable();
        $this->assertSame([$firstSku->id, $secondSku->id], $spy->skuIds);
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseCount('order_items', 0);
        $this->assertDatabaseHas('inventory_levels', ['sku_id' => $firstSku->id, 'reserved' => 0]);
        $this->assertDatabaseHas('inventory_levels', ['sku_id' => $secondSku->id, 'reserved' => 0]);
        $this->assertDatabaseHas('carts', ['status' => Cart::STATUS_ACTIVE]);
        $this->assertTrue($this->app['session']->has(CartService::SESSION_KEY));
    }

    public function test_backorder_reserves_only_physical_stock(): void
    {
        [, , $sku] = $this->sellableSku(stock: 1, skuAttributes: ['is_backorderable' => true]);
        $this->addToCart($sku, 4);

        $this->submitOrder($this->checkoutInput())->assertCreated();
        $this->assertDatabaseHas('inventory_levels', ['sku_id' => $sku->id, 'on_hand' => 1, 'reserved' => 1]);
    }

    public function test_one_cart_cannot_create_two_orders(): void
    {
        [, , $sku] = $this->sellableSku();
        $this->addToCart($sku);
        $this->submitOrder($this->checkoutInput())->assertCreated();

        $this->submitOrder($this->checkoutInput())->assertUnprocessable();
        $this->assertDatabaseCount('orders', 1);
    }

    public function test_different_keys_cannot_create_two_orders_for_the_same_cart(): void
    {
        [, , $sku] = $this->sellableSku(stock: 4);
        $this->addToCart($sku, 2);

        $this->submitOrder($this->checkoutInput(), (string) Str::uuid())->assertCreated();
        $this->submitOrder($this->checkoutInput(), (string) Str::uuid())->assertUnprocessable();

        $this->assertDatabaseCount('orders', 1);
        $this->assertDatabaseCount('order_items', 1);
        $this->assertDatabaseCount('checkout_attempts', 1);
        $this->assertDatabaseHas('inventory_levels', ['sku_id' => $sku->id, 'on_hand' => 4, 'reserved' => 2]);
        $this->assertDatabaseHas('carts', ['status' => Cart::STATUS_CONVERTED]);
    }

    public function test_same_key_replays_the_existing_order_without_repeating_inventory_or_items(): void
    {
        [, , $sku] = $this->sellableSku(stock: 5);
        $this->addToCart($sku, 2);
        $key = (string) Str::uuid();

        $this->submitOrder($this->checkoutInput(), $key)->assertCreated();
        $this->submitOrder($this->checkoutInput(), $key)->assertOk()
            ->assertJsonPath('status', 'completed')
            ->assertJsonPath('replayed', true);

        $this->assertDatabaseCount('orders', 1);
        $this->assertDatabaseCount('order_items', 1);
        $this->assertDatabaseCount('checkout_attempts', 1);
        $this->assertDatabaseHas('inventory_levels', ['sku_id' => $sku->id, 'on_hand' => 5, 'reserved' => 2]);
        $this->assertDatabaseHas('carts', ['status' => Cart::STATUS_CONVERTED]);

        $attempt = CheckoutAttempt::query()->firstOrFail();
        $persistedAttempt = json_encode($attempt->getAttributes(), JSON_THROW_ON_ERROR);
        $this->assertStringNotContainsString($key, $persistedAttempt);
        $this->assertStringNotContainsString('Samira Example', $persistedAttempt);
        $this->assertStringNotContainsString('+212600000000', $persistedAttempt);
    }

    public function test_same_key_with_changed_semantic_payload_returns_conflict(): void
    {
        [, , $sku] = $this->sellableSku();
        $this->addToCart($sku);
        $key = (string) Str::uuid();
        $this->submitOrder($this->checkoutInput(), $key)->assertCreated();

        $this->submitOrder(array_merge($this->checkoutInput(), ['customer_name' => 'Different Customer']), $key)
            ->assertConflict()->assertJsonPath('status', 'conflict');
        $this->assertDatabaseCount('orders', 1);
    }

    public function test_same_key_while_processing_returns_accepted_processing_state(): void
    {
        [, , $sku] = $this->sellableSku();
        $this->addToCart($sku);
        $this->get('/checkout')->assertOk();
        $key = (string) Str::uuid();
        $claim = app(CheckoutAttemptService::class)->claim($this->app['session']->driver(), $this->checkoutInput(), $key);

        $this->getJson('/checkout/orders/attempts/'.$key)->assertStatus(202)->assertJsonPath('status', 'processing');

        $this->submitOrder($this->checkoutInput(), $key)
            ->assertStatus(202)->assertJsonPath('status', 'processing');
        $this->assertSame(CheckoutAttempt::STATUS_PROCESSING, $claim['attempt']->fresh()->status);
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_retryable_attempt_can_be_reclaimed_with_the_same_key(): void
    {
        [, , $sku] = $this->sellableSku();
        $this->addToCart($sku);
        $this->get('/checkout')->assertOk();
        $key = (string) Str::uuid();
        $service = app(CheckoutAttemptService::class);
        $claim = $service->claim($this->app['session']->driver(), $this->checkoutInput(), $key);
        $service->markRetryable($claim['attempt']->id, $claim['claim_token']);

        $this->submitOrder($this->checkoutInput(), $key)->assertCreated();
        $this->assertDatabaseCount('orders', 1);
        $this->assertDatabaseHas('checkout_attempts', ['id' => $claim['attempt']->id, 'status' => CheckoutAttempt::STATUS_COMPLETED]);
    }

    public function test_expired_processing_lease_is_claimed_atomically_before_retry(): void
    {
        [, , $sku] = $this->sellableSku();
        $this->addToCart($sku);
        $this->get('/checkout')->assertOk();
        $key = (string) Str::uuid();
        $service = app(CheckoutAttemptService::class);
        $first = $service->claim($this->app['session']->driver(), $this->checkoutInput(), $key);
        $first['attempt']->update(['lease_expires_at' => now()->subSecond()]);

        $this->getJson('/checkout/orders/attempts/'.$key)->assertOk()->assertJsonPath('status', 'retryable');
        $this->submitOrder($this->checkoutInput(), $key)->assertCreated();
        $this->assertDatabaseCount('orders', 1);
    }

    public function test_guest_reconciliation_returns_completed_order_only_to_the_owner(): void
    {
        [, , $sku] = $this->sellableSku();
        $this->addToCart($sku);
        $this->get('/checkout')->assertOk();
        $key = (string) Str::uuid();
        $this->submitOrder($this->checkoutInput(), $key)->assertCreated();

        $this->getJson('/checkout/orders/attempts/'.$key)->assertOk()
            ->assertJsonPath('status', 'completed')
            ->assertJsonPath('order.status', Order::STATUS_PENDING);

        $this->withSession([CheckoutAttemptService::GUEST_OWNER_SESSION_KEY => bin2hex(random_bytes(32))])
            ->getJson('/checkout/orders/attempts/'.$key)->assertNotFound()->assertJsonPath('status', 'not_found');
        $this->getJson('/checkout/orders/attempts/'.Str::uuid())->assertNotFound()->assertJsonPath('status', 'not_found');
    }

    public function test_checkout_idempotency_key_is_required_and_validated(): void
    {
        [, , $sku] = $this->sellableSku();
        $this->addToCart($sku);
        $this->postJson('/checkout/orders', $this->checkoutInput())->assertUnprocessable()->assertJsonValidationErrors('idempotency_key');
        $this->submitOrder($this->checkoutInput(), 'predictable')->assertUnprocessable()->assertJsonValidationErrors('idempotency_key');
        $this->assertDatabaseCount('checkout_attempts', 0);
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_reconciliation_route_does_not_take_the_checkout_session_lock(): void
    {
        $route = app('router')->getRoutes()->getByName('checkout.orders.reconcile');
        $this->assertNull($route?->locksFor());
    }

    public function test_order_item_snapshots_survive_catalog_changes(): void
    {
        [$product, $variant, $sku] = $this->sellableSku();
        $this->addToCart($sku);
        $this->submitOrder($this->checkoutInput())->assertCreated();
        $item = OrderItem::query()->firstOrFail();
        $originalProductName = $item->product_name;
        $originalVariantName = $item->variant_name;
        $product->update(['name' => 'Changed Product']);
        $variant->update(['name' => 'Changed Variant']);
        $sku->prices()->firstOrFail()->update(['amount_minor' => 999]);

        $this->assertSame($originalProductName, $item->product_name);
        $this->assertSame($originalVariantName, $item->variant_name);
        $this->assertSame(10000, $item->fresh()->unit_price_minor);
    }

    public function test_no_active_or_empty_cart_is_rejected(): void
    {
        $this->submitOrder($this->checkoutInput())->assertUnprocessable();
        Cart::create(['status' => Cart::STATUS_ACTIVE]);
        $this->withSession([CartService::SESSION_KEY => Cart::query()->latest('id')->value('id')]);
        $this->submitOrder($this->checkoutInput())->assertUnprocessable();
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_invalid_payment_shipping_and_checkout_fields_are_rejected(): void
    {
        [, , $sku] = $this->sellableSku();
        $this->addToCart($sku);
        $this->submitOrder(array_merge($this->checkoutInput(), ['payment_method' => 'card']))->assertUnprocessable();
        $this->submitOrder(array_merge($this->checkoutInput(), ['country_code' => 'FR']))->assertUnprocessable();
        $this->submitOrder(['customer_name' => ''])->assertUnprocessable();
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_checkout_route_uses_session_blocking(): void
    {
        $route = app('router')->getRoutes()->getByName('checkout.orders.store');
        $this->assertSame(45, $route?->locksFor());
        $this->assertSame(5, $route?->waitsFor());
    }

    private function submitOrder(array $payload, ?string $key = null)
    {
        return $this->withHeader('Idempotency-Key', $key ?? (string) Str::uuid())
            ->postJson('/checkout/orders', $payload);
    }

    /** @return array<string, string> */
    private function checkoutInput(): array
    {
        return [
            'customer_name' => 'Samira Example',
            'customer_phone' => '+212600000000',
            'customer_email' => 'samira@example.test',
            'address_line1' => '1 Rue Example',
            'city' => 'Casablanca',
            'country_code' => 'ma',
            'payment_method' => 'cash_on_delivery',
        ];
    }

    private function addToCart(Sku $sku, int $quantity = 1): void
    {
        $this->postJson('/cart/items', ['sku_id' => $sku->id, 'quantity' => $quantity])->assertOk();
    }

    /** @return array{Product, ProductVariant, Sku} */
    private function sellableSku(int $price = 10000, int $stock = 5, array $skuAttributes = []): array
    {
        $suffix = uniqid();
        $collection = Collection::create(['name' => 'Core '.$suffix, 'slug' => 'core-'.$suffix]);
        $product = Product::create(['collection_id' => $collection->id, 'name' => 'Axis '.$suffix, 'slug' => 'axis-'.$suffix, 'status' => Product::STATUS_ACTIVE, 'is_active' => true]);
        $variant = ProductVariant::create(['product_id' => $product->id, 'slug' => 'black-'.$suffix, 'name' => 'Black '.$suffix, 'is_active' => true]);
        $sku = Sku::create(array_merge(['product_variant_id' => $variant->id, 'sku' => 'SKU-'.$suffix, 'status' => Sku::STATUS_ACTIVE], $skuAttributes));
        Price::create(['sku_id' => $sku->id, 'currency' => 'MAD', 'amount_minor' => $price]);
        $location = InventoryLocation::create(['code' => 'WH-'.$suffix, 'name' => 'Warehouse', 'is_active' => true]);
        InventoryLevel::create(['sku_id' => $sku->id, 'inventory_location_id' => $location->id, 'on_hand' => $stock, 'reserved' => 0]);

        return [$product, $variant, $sku];
    }
}
