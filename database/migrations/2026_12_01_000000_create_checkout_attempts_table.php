<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('checkout_attempts', function (Blueprint $table): void {
            $table->id();
            $table->string('owner_type', 16);
            $table->char('owner_hash', 64);
            $table->char('key_hash', 64);
            $table->char('payload_hash', 64);
            $table->char('cart_fingerprint', 64);
            $table->foreignId('cart_id')->constrained('carts')->restrictOnDelete();
            $table->string('status', 16)->default('processing');
            $table->char('claim_token_hash', 64)->nullable();
            $table->timestamp('lease_expires_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->unique(['owner_type', 'owner_hash', 'key_hash'], 'checkout_attempts_owner_key_unique');
            $table->index(['status', 'lease_expires_at'], 'checkout_attempts_status_lease_index');
            $table->index('cart_id', 'checkout_attempts_cart_index');
        });

        Schema::table('orders', function (Blueprint $table): void {
            $table->foreignId('checkout_attempt_id')->nullable()->unique()->constrained('checkout_attempts')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table): void {
            $table->dropUnique('orders_checkout_attempt_id_unique');
            $table->dropConstrainedForeignId('checkout_attempt_id');
        });

        Schema::dropIfExists('checkout_attempts');
    }
};
