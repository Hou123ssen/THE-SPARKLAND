<?php

namespace App\Services;

/**
 * Builds the focused, explicit Inertia data boundary for the Home V2 shell.
 * Sections remain absent until their approved Home tickets provide content.
 */
class HomePageData
{
    /**
     * @return array{
     *     hero: null,
     *     promo: null,
     *     startExploring: null,
     *     featuredFrames: array{primary: null, supporting: array<never, never>},
     *     featuredCollection: null,
     *     brandStory: null,
     *     commerceConfidence: array<never, never>,
     *     finalCta: null,
     *     footer: null
     * }
     */
    public function toArray(): array
    {
        return [
            'hero' => null,
            'promo' => null,
            'startExploring' => null,
            'featuredFrames' => [
                'primary' => null,
                'supporting' => [],
            ],
            'featuredCollection' => null,
            'brandStory' => null,
            'commerceConfidence' => [],
            'finalCta' => null,
            'footer' => null,
        ];
    }
}
