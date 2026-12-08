<!DOCTYPE html>
<html lang="en">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="csrf-token" content="{{ csrf_token() }}">
        <meta name="description" content="The Sparkland fashion eyewear campaign.">
        <title inertia>The Sparkland</title>
        @if (request()->routeIs('shop'))
            <link rel="preload" as="image" type="image/webp" href="/images/responsive/shop-demo/hero-main-768.webp" imagesrcset="/images/responsive/shop-demo/hero-main-320.webp 320w, /images/responsive/shop-demo/hero-main-480.webp 480w, /images/responsive/shop-demo/hero-main-768.webp 768w, /images/responsive/shop-demo/hero-main-881.webp 881w" imagesizes="(min-width: 1440px) 770px, (min-width: 1280px) calc(58.52vw - 72.56px), (min-width: 1024px) calc(58.52vw - 63.1px), (min-width: 640px) calc(100vw - 64px), calc(100vw - 40px)" fetchpriority="high">
        @endif
        <link rel="icon" type="image/png" sizes="64x64" href="/images/brand/sparkland-favicon.png">
        @viteReactRefresh
        @vite('resources/js/app.jsx')
        @inertiaHead
    </head>
    <body>
        @inertia
    </body>
</html>
