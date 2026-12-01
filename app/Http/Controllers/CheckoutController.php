<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreOrderRequest;
use App\Models\CheckoutAttempt;
use App\Models\Order;
use App\Services\CheckoutAttemptService;
use App\Services\OrderService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CheckoutController extends Controller
{
    public function store(StoreOrderRequest $request, OrderService $orders): JsonResponse
    {
        $key = (string) $request->header('Idempotency-Key', '');
        $result = $orders->place($request->session(), $request->validated(), $key);

        return match ($result['state']) {
            'completed' => response()->json([
                'status' => 'completed',
                'replayed' => $result['replayed'] ?? false,
                'order' => $orders->serialize($result['order']),
            ], ($result['replayed'] ?? false) ? 200 : 201),
            'processing' => response()->json(['status' => 'processing', 'retry_after_seconds' => 2], 202),
            'retryable' => response()->json(['status' => 'retryable'], 200),
            'rejected' => response()->json(['status' => 'rejected', 'message' => 'This checkout attempt was rejected.'], 422),
            default => response()->json(['status' => 'conflict', 'message' => 'The Cart or checkout request changed. Review the Cart before placing another order.'], 409),
        };
    }

    public function reconcile(Request $request, string $key, CheckoutAttemptService $attempts, OrderService $orders): JsonResponse
    {
        $owner = $attempts->reconciliationOwner($request->session());
        if ($owner === null) {
            return response()->json(['status' => 'not_found'], 404);
        }

        $attempt = $attempts->findForOwner($owner, $key);
        if ($attempt === null) {
            return response()->json(['status' => 'not_found'], 404);
        }

        $attempt = $attempts->resolveExpiredLease($attempt);

        if ($attempt->status === CheckoutAttempt::STATUS_COMPLETED) {
            $order = Order::query()->where('checkout_attempt_id', $attempt->id)->with('items')->first();
            if ($order === null) {
                return response()->json(['status' => 'processing', 'retry_after_seconds' => 2], 202);
            }

            return response()->json(['status' => 'completed', 'order' => $orders->serialize($order)]);
        }

        if ($attempt->status === CheckoutAttempt::STATUS_PROCESSING) {
            return response()->json(['status' => 'processing', 'retry_after_seconds' => 2], 202);
        }

        return response()->json(['status' => $attempt->status]);
    }
}
