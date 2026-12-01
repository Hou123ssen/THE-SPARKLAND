<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;
use LogicException;

#[Fillable([
    'owner_type', 'owner_hash', 'key_hash', 'payload_hash', 'cart_fingerprint', 'cart_id',
    'status', 'claim_token_hash', 'lease_expires_at', 'completed_at',
])]
class CheckoutAttempt extends Model
{
    public const STATUS_PROCESSING = 'processing';

    public const STATUS_COMPLETED = 'completed';

    public const STATUS_RETRYABLE = 'retryable';

    public const STATUS_REJECTED = 'rejected';

    public function transitionTo(string $status): void
    {
        $allowed = match ($this->status) {
            self::STATUS_PROCESSING => [self::STATUS_COMPLETED, self::STATUS_RETRYABLE, self::STATUS_REJECTED],
            self::STATUS_RETRYABLE => [self::STATUS_PROCESSING],
            default => [],
        };
        if (! in_array($status, $allowed, true)) {
            throw new LogicException("Illegal checkout attempt transition: {$this->status} -> {$status}");
        }

        $this->status = $status;
    }

    public function cart(): BelongsTo
    {
        return $this->belongsTo(Cart::class);
    }

    public function order(): HasOne
    {
        return $this->hasOne(Order::class, 'checkout_attempt_id');
    }

    protected function casts(): array
    {
        return ['lease_expires_at' => 'datetime', 'completed_at' => 'datetime'];
    }
}
