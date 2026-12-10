import { Link } from "@inertiajs/react";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import ResponsivePublicImage from "../../Components/ResponsivePublicImage.jsx";
import "./HomeHero.css";

export default function HomeHero({ hero }) {
  const [mediaFailed, setMediaFailed] = useState(false);
  if (!hero?.headline) return null;
  const media = hero.media?.src && !mediaFailed ? hero.media : null;

  return (
    <section
      className="home-v2-hero"
      data-home-hero
      data-home-hero-media={media ? "owner-media" : "fallback"}
      aria-labelledby="home-hero-heading"
    >
      {media ? (
        <>
          <ResponsivePublicImage
            src={media.src}
            alt={media.alt}
            sizes={media.sizes}
            loading="eager"
            fetchPriority="high"
            decoding="async"
            pictureClassName="home-v2-hero__media"
            className="home-v2-hero__image"
            style={{
              "--home-hero-object-position-mobile": media.objectPosition?.mobile ?? "center",
              "--home-hero-object-position-desktop": media.objectPosition?.desktop ?? "center",
            }}
            onError={() => setMediaFailed(true)}
          />
          <div className="home-v2-hero__scrim" aria-hidden="true" />
        </>
      ) : null}
      <div className="home-v2-hero__copy" data-home-hero-copy>
        <h1
          id="home-hero-heading"
          className="max-w-[10ch] break-words font-headline text-[clamp(1.4rem,7vw,2rem)] font-black uppercase leading-[.88] tracking-[-.06em] [overflow-wrap:anywhere] lg:text-[clamp(3.5rem,5.2vw,5rem)]"
        >
          {hero.headline}
        </h1>
        {hero.supportingCopy ? (
          <p data-home-hero-supporting className="mt-2 max-w-[25rem] text-[.8rem] leading-[1.4] lg:mt-3 lg:text-[1rem]">
            {hero.supportingCopy}
          </p>
        ) : null}
        {hero.cta?.href && hero.cta?.label ? (
          <Link
            href={hero.cta.href}
            className="mt-3 inline-flex min-h-11 items-center justify-center gap-4 bg-[#0057C8] px-4 text-[.62rem] font-bold uppercase tracking-[.15em] text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0057C8] lg:mt-4 lg:px-5"
          >
            <span>{hero.cta.label}</span>
            <ArrowRight aria-hidden="true" size={17} strokeWidth={1.8} />
          </Link>
        ) : null}
      </div>
    </section>
  );
}
