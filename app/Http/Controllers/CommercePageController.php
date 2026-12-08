<?php

namespace App\Http\Controllers;

use App\Services\CheckoutAttemptService;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class CommercePageController extends Controller
{
    public function bag(): Response
    {
        return Inertia::render('Bag');
    }

    public function checkout(Request $request): Response
    {
        if (! $request->user() && ! $request->session()->has(CheckoutAttemptService::GUEST_OWNER_SESSION_KEY)) {
            // Persist a stable guest owner before the browser can submit an Order,
            // so a concurrent unblocked reconciliation request can observe it.
            $request->session()->put(CheckoutAttemptService::GUEST_OWNER_SESSION_KEY, bin2hex(random_bytes(32)));
        }

        return Inertia::render('Checkout');
    }
}
