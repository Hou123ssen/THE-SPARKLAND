<?php

namespace App\Services;

use App\Models\Cart;
use App\Models\CheckoutAttempt;
use App\Models\Order;
use Illuminate\Contracts\Session\Session;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class CheckoutAttemptService
{
    public const GUEST_OWNER_SESSION_KEY = 'checkout.owner_token';

    public const LEASE_SECONDS = 90;

    /**
     * Claim a durable logical submission. Cart identity and its ordered SKU/quantity
     * list are fingerprinted while the Cart and its lines are locked.
     *
     * @param  array<string, mixed>  $input
     * @return array{state: string, attempt?: CheckoutAttempt, claim_token?: string, order?: Order}
     */
    public function claim(Session $session, array $input, string $key): array
    {
        $this->validateKey($key);
        [$ownerType, $ownerHash] = $this->owner($session);
        $keyHash = $this->hmac('idempotency-key', $key);

        $existing = CheckoutAttempt::query()
            ->where('owner_type', $ownerType)
            ->where('owner_hash', $ownerHash)
            ->where('key_hash', $keyHash)
            ->first();

        if ($existing !== null) {
            return $this->resolveExisting($existing, $input);
        }

        $claimToken = bin2hex(random_bytes(32));
        try {
            $attempt = DB::transaction(function () use ($session, $input, $ownerType, $ownerHash, $keyHash, $claimToken): CheckoutAttempt {
                $cartId = $session->get(CartService::SESSION_KEY);
                if (! is_int($cartId) && ! ctype_digit((string) $cartId)) {
                    throw ValidationException::withMessages(['cart' => 'An active cart is required to place an order.']);
                }

                $cart = Cart::query()->whereKey((int) $cartId)
                    ->where('status', Cart::STATUS_ACTIVE)
                    ->lockForUpdate()
                    ->first();
                if ($cart === null) {
                    throw ValidationException::withMessages(['cart' => 'An active cart is required to place an order.']);
                }

                $cart->load(['items' => fn ($items) => $items->orderBy('sku_id')->orderBy('id')->lockForUpdate()]);
                if ($cart->items->isEmpty()) {
                    throw ValidationException::withMessages(['cart' => 'Your cart is empty.']);
                }

                $cartFingerprint = $this->cartFingerprint($cart);

                return CheckoutAttempt::query()->create([
                    'owner_type' => $ownerType,
                    'owner_hash' => $ownerHash,
                    'key_hash' => $keyHash,
                    'payload_hash' => $this->payloadFingerprint($input, $cart->id, $cartFingerprint),
                    'cart_fingerprint' => $cartFingerprint,
                    'cart_id' => $cart->id,
                    'status' => CheckoutAttempt::STATUS_PROCESSING,
                    'claim_token_hash' => $this->hmac('claim-token', $claimToken),
                    'lease_expires_at' => now()->addSeconds(self::LEASE_SECONDS),
                ]);
            });
        } catch (QueryException $exception) {
            // A concurrent insert for the same owner/key is expected; all other DB
            // failures still surface normally instead of being disguised as a replay.
            $winner = CheckoutAttempt::query()
                ->where('owner_type', $ownerType)
                ->where('owner_hash', $ownerHash)
                ->where('key_hash', $keyHash)
                ->first();
            if ($winner === null) {
                throw $exception;
            }

            return $this->resolveExisting($winner, $input);
        }

        return ['state' => 'claimed', 'attempt' => $attempt, 'claim_token' => $claimToken];
    }

    /** @param array<string, mixed> $input */
    private function resolveExisting(CheckoutAttempt $attempt, array $input): array
    {
        $expected = $this->payloadFingerprint($input, $attempt->cart_id, $attempt->cart_fingerprint);
        if (! hash_equals($attempt->payload_hash, $expected)) {
            return ['state' => 'conflict', 'attempt' => $attempt];
        }

        if ($attempt->status === CheckoutAttempt::STATUS_COMPLETED) {
            $order = Order::query()->where('checkout_attempt_id', $attempt->id)->with('items')->first();

            return $order === null ? ['state' => 'processing', 'attempt' => $attempt] : ['state' => 'completed', 'attempt' => $attempt, 'order' => $order];
        }

        if ($attempt->status === CheckoutAttempt::STATUS_REJECTED) {
            return ['state' => 'rejected', 'attempt' => $attempt];
        }

        if ($attempt->status === CheckoutAttempt::STATUS_PROCESSING && $attempt->lease_expires_at?->isFuture()) {
            return ['state' => 'processing', 'attempt' => $attempt];
        }

        if (! in_array($attempt->status, [CheckoutAttempt::STATUS_RETRYABLE, CheckoutAttempt::STATUS_PROCESSING], true)) {
            return ['state' => 'processing', 'attempt' => $attempt];
        }

        $claimToken = bin2hex(random_bytes(32));
        $claimed = DB::transaction(function () use ($attempt, $claimToken): array {
            $locked = CheckoutAttempt::query()->whereKey($attempt->id)->lockForUpdate()->firstOrFail();
            if ($locked->status === CheckoutAttempt::STATUS_COMPLETED) {
                $order = Order::query()->where('checkout_attempt_id', $locked->id)->with('items')->first();

                return $order === null ? ['state' => 'processing', 'attempt' => $locked] : ['state' => 'completed', 'attempt' => $locked, 'order' => $order];
            }
            if ($locked->status === CheckoutAttempt::STATUS_REJECTED) {
                return ['state' => 'rejected', 'attempt' => $locked];
            }
            if ($locked->status === CheckoutAttempt::STATUS_PROCESSING && $locked->lease_expires_at?->isFuture()) {
                return ['state' => 'processing', 'attempt' => $locked];
            }

            // Expiry only permits a claim while holding the attempt row lock. A live
            // Order transaction holds this same row lock through commit/rollback.
            if ($locked->status === CheckoutAttempt::STATUS_RETRYABLE) {
                $locked->transitionTo(CheckoutAttempt::STATUS_PROCESSING);
            }
            $locked->update([
                'status' => $locked->status,
                'claim_token_hash' => $this->hmac('claim-token', $claimToken),
                'lease_expires_at' => now()->addSeconds(self::LEASE_SECONDS),
            ]);

            return ['state' => 'claimed', 'attempt' => $locked->fresh(), 'claim_token' => $claimToken];
        });

        return $claimed;
    }

    /** @param array<string, mixed> $input */
    public function matchesPayload(CheckoutAttempt $attempt, array $input, string $cartFingerprint): bool
    {
        return hash_equals(
            $attempt->payload_hash,
            $this->payloadFingerprint($input, $attempt->cart_id, $cartFingerprint),
        );
    }

    public function matchesClaim(CheckoutAttempt $attempt, string $claimToken): bool
    {
        return $attempt->claim_token_hash !== null
            && hash_equals($attempt->claim_token_hash, $this->hmac('claim-token', $claimToken));
    }

    public function cartFingerprint(Cart $cart): string
    {
        $lines = $cart->items->sortBy(fn ($item): array => [$item->sku_id, $item->id])
            ->map(fn ($item): array => ['sku_id' => (int) $item->sku_id, 'quantity' => (int) $item->quantity])
            ->values()->all();

        return $this->hmac('cart-state', $this->canonicalJson(['cart_id' => (int) $cart->id, 'lines' => $lines]));
    }

    /** @param array<string, mixed> $input */
    private function payloadFingerprint(array $input, int $cartId, string $cartFingerprint): string
    {
        // Canonicalize only user-controlled semantic fields. Money, stock, prices,
        // shipping quotes, and other volatile server state are intentionally absent.
        $canonical = [
            'customer_name' => $this->normalizeText($input['customer_name'] ?? ''),
            'customer_phone' => preg_replace('/[\s().-]+/u', '', trim((string) ($input['customer_phone'] ?? ''))),
            'customer_email' => strtolower(trim((string) ($input['customer_email'] ?? ''))),
            'address_line1' => $this->normalizeText($input['address_line1'] ?? ''),
            'address_line2' => $this->normalizeText($input['address_line2'] ?? ''),
            'city' => $this->normalizeText($input['city'] ?? ''),
            'country_code' => strtoupper(trim((string) ($input['country_code'] ?? ''))),
            'payment_method' => strtolower(trim((string) ($input['payment_method'] ?? ''))),
            'coupon_code' => strtoupper(trim((string) ($input['coupon_code'] ?? ''))),
            'cart_id' => $cartId,
            'cart_fingerprint' => $cartFingerprint,
        ];

        return $this->hmac('canonical-checkout-payload', $this->canonicalJson($canonical));
    }

    private function normalizeText(mixed $value): string
    {
        return preg_replace('/\s+/u', ' ', trim((string) $value)) ?? trim((string) $value);
    }

    private function canonicalJson(array $value): string
    {
        return json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    }

    private function owner(Session $session): array
    {
        if (Auth::id() !== null) {
            return ['user', $this->hmac('owner-user', (string) Auth::id())];
        }

        $token = $session->get(self::GUEST_OWNER_SESSION_KEY);
        if (! is_string($token) || strlen($token) < 64) {
            $token = bin2hex(random_bytes(32));
            $session->put(self::GUEST_OWNER_SESSION_KEY, $token);
        }

        return ['guest', $this->hmac('owner-guest', $token)];
    }

    public function reconciliationOwner(Session $session): ?array
    {
        if (Auth::id() !== null) {
            return ['user', $this->hmac('owner-user', (string) Auth::id())];
        }

        $token = $session->get(self::GUEST_OWNER_SESSION_KEY);
        if (! is_string($token) || strlen($token) < 64) {
            return null;
        }

        return ['guest', $this->hmac('owner-guest', $token)];
    }

    public function findForOwner(array $owner, string $key): ?CheckoutAttempt
    {
        $this->validateKey($key);

        return CheckoutAttempt::query()
            ->where('owner_type', $owner[0])
            ->where('owner_hash', $owner[1])
            ->where('key_hash', $this->hmac('idempotency-key', $key))
            ->first();
    }

    public function resolveExpiredLease(CheckoutAttempt $attempt): CheckoutAttempt
    {
        if ($attempt->status !== CheckoutAttempt::STATUS_PROCESSING || $attempt->lease_expires_at?->isFuture()) {
            return $attempt;
        }

        return DB::transaction(function () use ($attempt): CheckoutAttempt {
            $locked = CheckoutAttempt::query()->whereKey($attempt->id)->lockForUpdate()->firstOrFail();
            if ($locked->status !== CheckoutAttempt::STATUS_PROCESSING || $locked->lease_expires_at?->isFuture()) {
                return $locked;
            }

            if (Order::query()->where('checkout_attempt_id', $locked->id)->exists()) {
                // Order and completion normally commit atomically. Keep this defensive
                // repair under the row lock in case an older/partial deployment exists.
                $locked->transitionTo(CheckoutAttempt::STATUS_COMPLETED);
                $locked->update(['status' => $locked->status, 'claim_token_hash' => null, 'lease_expires_at' => null, 'completed_at' => now()]);

                return $locked->fresh();
            }

            // This row lock waits for any in-flight Order transaction that owns the
            // attempt row. Only after acquiring it may an expired claim become retryable.
            $locked->transitionTo(CheckoutAttempt::STATUS_RETRYABLE);
            $locked->update(['status' => $locked->status, 'claim_token_hash' => null, 'lease_expires_at' => null]);

            return $locked->fresh();
        });
    }

    public function reject(int $attemptId, string $claimToken): void
    {
        DB::transaction(function () use ($attemptId, $claimToken): void {
            $attempt = CheckoutAttempt::query()->whereKey($attemptId)->lockForUpdate()->first();
            if ($attempt === null || $attempt->status !== CheckoutAttempt::STATUS_PROCESSING || ! $this->matchesClaim($attempt, $claimToken)) {
                return;
            }

            $attempt->transitionTo(CheckoutAttempt::STATUS_REJECTED);
            $attempt->update([
                'status' => $attempt->status,
                'claim_token_hash' => null,
                'lease_expires_at' => null,
            ]);
        });
    }

    public function markRetryable(int $attemptId, string $claimToken): void
    {
        DB::transaction(function () use ($attemptId, $claimToken): void {
            $attempt = CheckoutAttempt::query()->whereKey($attemptId)->lockForUpdate()->first();
            if ($attempt === null || $attempt->status !== CheckoutAttempt::STATUS_PROCESSING || ! $this->matchesClaim($attempt, $claimToken)) {
                return;
            }

            $orderExists = Order::query()->where('checkout_attempt_id', $attempt->id)->exists();
            if ($orderExists) {
                return;
            }

            $attempt->transitionTo(CheckoutAttempt::STATUS_RETRYABLE);
            $attempt->update([
                'status' => $attempt->status,
                'claim_token_hash' => null,
                'lease_expires_at' => null,
            ]);
        });
    }

    public function validateKey(string $key): void
    {
        if (! Str::isUuid($key)) {
            throw ValidationException::withMessages(['idempotency_key' => 'A valid checkout request key is required.']);
        }
    }

    private function hmac(string $purpose, string $value): string
    {
        $applicationKey = (string) config('app.key');
        if (str_starts_with($applicationKey, 'base64:')) {
            $decoded = base64_decode(substr($applicationKey, 7), true);
            if ($decoded !== false) {
                $applicationKey = $decoded;
            }
        }

        return hash_hmac('sha256', "the-sparkland:{$purpose}:v1\0".$value, $applicationKey);
    }
}
