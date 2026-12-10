import { Link } from "@inertiajs/react";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import ResponsivePublicImage from "../../Components/ResponsivePublicImage.jsx";
import "./StartExploring.css";

export default function StartExploring({ section }) {
  const [failedMedia, setFailedMedia] = useState({});
  if (!section?.heading || !Array.isArray(section.items) || section.items.length !== 2) return null;

  return (
    <section className="home-v2-exploring" aria-labelledby="home-v2-exploring-heading" data-home-start-exploring>
      <header className="home-v2-exploring__header">
        <h2 id="home-v2-exploring-heading">{section.heading}</h2>
        {section.supportingCopy ? <p>{section.supportingCopy}</p> : null}
      </header>
      <div className="home-v2-exploring__panels">
        {section.items.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            className={`home-v2-exploring__link home-v2-exploring__link--${item.key}`}
            data-home-exploring-link={item.key}
          >
            <article className="home-v2-exploring__card" data-media-state={item.media?.src && !failedMedia[item.key] ? "ready" : "fallback"}>
              {item.media?.src && !failedMedia[item.key] ? (
                <ResponsivePublicImage
                  src={item.media.src}
                  alt={item.media.alt}
                  sizes={item.media.sizes}
                  loading="lazy"
                  decoding="async"
                  pictureClassName="home-v2-exploring__media"
                  className="home-v2-exploring__image"
                  onError={() => setFailedMedia((current) => ({ ...current, [item.key]: true }))}
                />
              ) : null}
              <h3>{item.label === "SHOP ALL FRAMES" ? <>SHOP{" "}<br />ALL FRAMES</> : item.label}</h3>
              {item.supportingCopy ? <p>{item.supportingCopy}</p> : null}
              <span className="home-v2-exploring__affordance" aria-hidden="true" data-directional-affordance>
                <ArrowRight size={14} strokeWidth={1.8} />
              </span>
            </article>
          </Link>
        ))}
      </div>
    </section>
  );
}
