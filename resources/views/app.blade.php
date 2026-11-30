<!DOCTYPE html>
<html lang="en">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="csrf-token" content="{{ csrf_token() }}">
        <meta name="description" content="The Sparkland fashion eyewear campaign.">
        <title inertia>The Sparkland</title>
        <link rel="icon" href="/images/sparkland-logo.png">
        <link rel="preload" as="image" href="/images/sparkland-logo.png" fetchpriority="high">
        @viteReactRefresh
        @vite('resources/js/app.jsx')
        @inertiaHead
    </head>
    <body>
        @inertia
    </body>
</html>
