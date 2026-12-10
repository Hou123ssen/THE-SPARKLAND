<?php

namespace App\Services;

/**
 * Builds the focused, explicit Inertia data boundary for the Home V2 shell.
 * Editorial content remains small, feature-local configuration behind this
 * serialization boundary. Later sections stay absent until their tickets.
 */
class HomePageData
{
    private const MEDIA = [
        'home-hero' => [
            'src' => '/images/home-v2/home-hero.webp',
            'width' => 1672,
            'height' => 941,
            'sizes' => '(min-width: 1440px) 1280px, (min-width: 1024px) calc(100vw - 80px), calc(100vw - 32px)',
            'objectPosition' => ['mobile' => '0% 50%', 'desktop' => '70% 20%'],
        ],
        'shop-all-frames' => [
            'src' => '/images/home-v2/shop-all-frames.webp',
            'width' => 1448,
            'height' => 1086,
            'sizes' => '(min-width: 1440px) 628px, (min-width: 1024px) calc(50vw - 64px), calc(100vw - 32px)',
            'objectPosition' => ['mobile' => '50% 50%', 'desktop' => '50% 50%'],
        ],
        'explore-collections' => [
            'src' => '/images/home-v2/explore-collections.webp',
            'width' => 1448,
            'height' => 1086,
            'sizes' => '(min-width: 1440px) 628px, (min-width: 1024px) calc(50vw - 64px), calc(100vw - 32px)',
            'objectPosition' => ['mobile' => '68% 50%', 'desktop' => '68% 50%'],
        ],
    ];

    /**
     * @return array{
     *     hero: array{
     *         headline: string,
     *         supportingCopy: ?string,
     *         media: ?array{src: string, alt: string, width: int, height: int, sizes: string, objectPosition: array{mobile: string, desktop: string}},
     *         cta: ?array{label: string, href: string}
     *     },
     *     promo: null,
     *     startExploring: array{heading: string, supportingCopy: ?string, items: array<array{key: string, label: string, supportingCopy: ?string, href: string, media: ?array}>},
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
        $editorialHero = config('home.hero', []);
        $headline = is_string($editorialHero['headline'] ?? null)
            ? trim($editorialHero['headline'])
            : '';
        $supportingCopy = is_string($editorialHero['supporting_copy'] ?? null)
            ? trim($editorialHero['supporting_copy'])
            : '';
        $ctaConfig = is_array($editorialHero['cta'] ?? null) ? $editorialHero['cta'] : [];
        $ctaHref = match ($ctaConfig['destination'] ?? null) {
            'shop' => route('shop', [], false),
            default => null,
        };
        $editorialExploring = config('home.start_exploring', []);
        $shopExploring = is_array($editorialExploring['shop'] ?? null) ? $editorialExploring['shop'] : [];
        $collectionsExploring = is_array($editorialExploring['collections'] ?? null) ? $editorialExploring['collections'] : [];

        return [
            'hero' => [
                'headline' => $headline !== '' ? $headline : 'THE SPARKLAND',
                'supportingCopy' => $supportingCopy !== '' ? $supportingCopy : null,
                'media' => $this->editorialMedia($editorialHero['media'] ?? null),
                'cta' => $ctaHref !== null && is_string($ctaConfig['label'] ?? null) && trim($ctaConfig['label']) !== ''
                    ? ['label' => trim($ctaConfig['label']), 'href' => $ctaHref]
                    : null,
            ],
            'promo' => null,
            'startExploring' => [
                'heading' => 'START EXPLORING',
                'supportingCopy' => 'Two ways to discover The Sparkland.',
                'items' => [
                    [
                        'key' => 'shop',
                        'label' => $this->configuredCopy($shopExploring['label'] ?? null, 'SHOP ALL FRAMES'),
                        'supportingCopy' => $this->optionalCopy($shopExploring['supporting_copy'] ?? null),
                        'href' => route('shop', [], false),
                        'media' => $this->editorialMedia($shopExploring['media'] ?? null),
                    ],
                    [
                        'key' => 'collections',
                        'label' => $this->configuredCopy($collectionsExploring['label'] ?? null, 'EXPLORE COLLECTIONS'),
                        'supportingCopy' => $this->optionalCopy($collectionsExploring['supporting_copy'] ?? null),
                        'href' => route('collections.index', [], false),
                        'media' => $this->editorialMedia($collectionsExploring['media'] ?? null),
                    ],
                ],
            ],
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

    private function editorialMedia(mixed $mediaConfig): ?array
    {
        if (! is_array($mediaConfig) || ! is_string($mediaConfig['asset'] ?? null)) {
            return null;
        }

        $asset = self::MEDIA[$mediaConfig['asset']] ?? null;
        $alt = $this->optionalCopy($mediaConfig['alt'] ?? null);

        if ($asset === null || $alt === null) {
            return null;
        }

        return [...$asset, 'alt' => $alt];
    }

    private function configuredCopy(mixed $value, string $fallback): string
    {
        return $this->optionalCopy($value) ?? $fallback;
    }

    private function optionalCopy(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $copy = trim($value);

        return $copy !== '' ? $copy : null;
    }
}
