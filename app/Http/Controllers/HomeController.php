<?php

namespace App\Http\Controllers;

use App\Services\HomePageData;
use Inertia\Inertia;
use Inertia\Response;

class HomeController extends Controller
{
    public function __invoke(HomePageData $homePageData): Response
    {
        return Inertia::render('Home', [
            'home' => $homePageData->toArray(),
        ]);
    }
}
