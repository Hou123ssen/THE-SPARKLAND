<?php

namespace App\Services;

use App\Exceptions\CheckoutAttemptConflictException;
use App\Models\Cart;
use App\Models\CheckoutAttempt;
use App\Models\Order;
use App\Models\OrderItem;
use Illuminate\Contracts\Session\Session;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Throwable;

class OrderService
{
    public function __construct(
        private readonly CartService $carts,
        private readonly CartTotalsService $totals,
        private readonly InventoryReservationService $inventory,
        private readonly CheckoutAttemptService $attempts,
    ) {}

    /** @param array<string, mixed> $input @return array{state: string, order?: Order, replayed?: bool} */
    public function place(Session $session, array $input, string $key): array
    {
        $claim = $this->attempts->claim($session, $input, $key);
        if ($claim['state'] !== 'claimed') {
            if ($claim['state'] === 'completed') {
                $session->forget(CartService::SESSION_KEY);
                $claim['replayed'] = true;
            }

            return $claim;
        }

        /** @var CheckoutAttempt $claimedAttempt */
        $claimedAttempt = $claim['attempt'];
        $claimToken = $claim['claim_token'];

        try {
            $order = DB::transaction(function () use ($claimedAttempt, $claimToken, $input): Order {
                $attempt = CheckoutAttempt::query()->whereKey($claimedAttempt->id)->lockForUpdate()->firstOrFail();
                if ($attempt->status !== CheckoutAttempt::STATUS_PROCESSING || ! $this->attempts->matchesClaim($attempt, $claimToken)) {
                    throw new CheckoutAttemptConflictException('This checkout attempt is no longer claimed by this request.');
                }

                $lockedCart = Cart::query()
                    ->whereKey($attempt->cart_id)
                    ->where('status', Cart::STATUS_ACTIVE)
                    ->lockForUpdate()
                    ->first();
                if ($lockedCart === null) {
                    throw new CheckoutAttemptConflictException('The original Cart is no longer active.');
                }

                $lockedCart->load(['items' => fn ($items) => $items->orderBy('sku_id')->orderBy('id')->lockForUpdate()]);
                if ($lockedCart->items->isEmpty()) {
                    throw new CheckoutAttemptConflictException('The original Cart contents changed.');
                }
                $cartFingerprint = $this->attempts->cartFingerprint($lockedCart);
                if (! hash_equals($attempt->cart_fingerprint, $cartFingerprint)
                    || ! $this->attempts->matchesPayload($attempt, $input, $cartFingerprint)) {
                    throw new CheckoutAttemptConflictException('The checkout data or Cart changed after this attempt was claimed.');
                }

                $pricing = $this->carts->authoritativePricing($lockedCart);
                $quote = $this->totals->quoteFromPricing(
                    $pricing,
                    $input['coupon_code'] ?? null,
                    $input['country_code'],
                );

                if (! $pricing['can_quote']) {
                    throw ValidationException::withMessages(['cart' => 'This cart cannot currently be ordered.']);
                }

                foreach ($lockedCart->items->sortBy('sku_id') as $item) {
                    $this->inventory->reserve($item->sku, $item->quantity);
                }

                $order = Order::create([
                    'order_number' => Order::generateOrderNumber(),
                    'cart_id' => $lockedCart->id,
                    'checkout_attempt_id' => $attempt->id,
                    'user_id' => Auth::id(),
                    'customer_name' => $input['customer_name'],
                    'customer_phone' => $input['customer_phone'],
                    'customer_email' => $input['customer_email'] ?? null,
                    'address_line1' => $input['address_line1'],
                    'address_line2' => $input['address_line2'] ?? null,
                    'city' => $input['city'],
                    'country_code' => $input['country_code'],
                    'currency' => $quote['currency'],
                    'merchandise_subtotal_minor' => $quote['merchandise_subtotal']['amount_minor'],
                    'discount_minor' => $quote['discount']['amount_minor'],
                    'shipping_minor' => $quote['shipping']['amount_minor'],
                    'total_minor' => $quote['total']['amount_minor'],
                    'coupon_code' => $quote['coupon']['code'] ?? null,
                    'shipping_zone_code' => $quote['shipping_zone'],
                    'payment_method' => Order::PAYMENT_METHOD_COD,
                    'status' => Order::STATUS_PENDING,
                    'payment_status' => Order::PAYMENT_PENDING,
                    'placed_at' => now(),
                ]);

                foreach ($lockedCart->items as $item) {
                    $line = $pricing['lines'][$item->id];
                    $sku = $item->sku;
                    $variant = $sku->variant;
                    $product = $variant?->product;
                    $options = $sku->optionValues
                        ->sortBy(fn ($value): array => [$value->option?->display_order ?? PHP_INT_MAX, $value->id])
                        ->map(fn ($value): array => [
                            'option' => ['code' => $value->option?->code, 'name' => $value->option?->name],
                            'value' => ['code' => $value->code, 'label' => $value->label],
                        ])->values()->all();

                    OrderItem::create([
                        'order_id' => $order->id,
                        'sku_id' => $sku->id,
                        'sku_code' => $sku->sku,
                        'product_name' => $product?->name ?? 'Unknown product',
                        'variant_name' => $variant?->name,
                        'selected_options' => $options,
                        'quantity' => $item->quantity,
                        'unit_price_minor' => $line['unit_price']['amount_minor'],
                        'line_total_minor' => $line['line_total']['amount_minor'],
                    ]);
                }

                $lockedCart->update(['status' => Cart::STATUS_CONVERTED]);
                $attempt->transitionTo(CheckoutAttempt::STATUS_COMPLETED);
                $attempt->update([
                    'status' => $attempt->status,
                    'claim_token_hash' => null,
                    'lease_expires_at' => null,
                    'completed_at' => now(),
                ]);

                return $order->fresh('items');
            });

            $session->forget(CartService::SESSION_KEY);

            return ['state' => 'completed', 'order' => $order, 'replayed' => false];
        } catch (ValidationException $exception) {
            $this->attempts->reject($claimedAttempt->id, $claimToken);
            throw $exception;
        } catch (CheckoutAttemptConflictException $exception) {
            $this->attempts->reject($claimedAttempt->id, $claimToken);

            return ['state' => 'conflict'];
        } catch (QueryException $exception) {
            $winningOrder = Order::query()->where('cart_id', $claimedAttempt->cart_id)->first();
            if ($winningOrder !== null && $winningOrder->checkout_attempt_id !== $claimedAttempt->id) {
                $this->attempts->reject($claimedAttempt->id, $claimToken);

                return ['state' => 'conflict'];
            }

            // Re-read the primary database before marking retryable. If COMMIT was
            // acknowledged ambiguously, the atomic Order/attempt link will exist.
            $this->attempts->markRetryable($claimedAttempt->id, $claimToken);
            throw $exception;
        } catch (Throwable $exception) {
            // Do not guess whether a failed response means rollback. markRetryable
            // checks the committed Order link under lock before changing state.
            $this->attempts->markRetryable($claimedAttempt->id, $claimToken);
            throw $exception;
        }
    }

    /** @return array<string, mixed> */
    public function serialize(Order $order): array
    {
        $order->loadMissing('items');

        return [
            'order_number' => $order->order_number,
            'status' => $order->status,
            'payment_status' => $order->payment_status,
            'payment_method' => $order->payment_method,
            'customer' => [
                'name' => $order->customer_name,
                'phone' => $order->customer_phone,
                'email' => $order->customer_email,
            ],
            'address' => [
                'line1' => $order->address_line1,
                'line2' => $order->address_line2,
                'city' => $order->city,
                'country_code' => $order->country_code,
            ],
            'currency' => $order->currency,
            'coupon_code' => $order->coupon_code,
            'shipping_zone_code' => $order->shipping_zone_code,
            'merchandise_subtotal' => ['amount_minor' => $order->merchandise_subtotal_minor, 'currency' => $order->currency],
            'discount' => ['amount_minor' => $order->discount_minor, 'currency' => $order->currency],
            'shipping' => ['amount_minor' => $order->shipping_minor, 'currency' => $order->currency],
            'total' => ['amount_minor' => $order->total_minor, 'currency' => $order->currency],
            'items' => $order->items->map(fn (OrderItem $item): array => [
                'sku_code' => $item->sku_code,
                'product_name' => $item->product_name,
                'variant_name' => $item->variant_name,
                'selected_options' => $item->selected_options,
                'quantity' => $item->quantity,
                'unit_price' => ['amount_minor' => $item->unit_price_minor, 'currency' => $order->currency],
                'line_total' => ['amount_minor' => $item->line_total_minor, 'currency' => $order->currency],
            ])->all(),
            'placed_at' => $order->placed_at?->toISOString(),
        ];
    }
}
