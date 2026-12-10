import { publicResponsiveImages } from "./PublicResponsiveImageManifest.js";

export function publicImageWebpCandidates(src) {
  return publicResponsiveImages[src]?.webp ?? [];
}

export function publicImageSrcSet(candidates) {
  return candidates
    .filter((candidate) => Number.isFinite(Number(candidate.width)) && Number(candidate.width) > 0)
    .map((candidate) => `${candidate.url} ${Number(candidate.width)}w`)
    .join(", ");
}

export default function ResponsivePublicImage({
  src,
  alt = "",
  className = "",
  sizes = "100vw",
  loading = "lazy",
  fetchPriority = "auto",
  decoding = "async",
  pictureClassName = "contents",
  style,
  imageRef,
  onError,
}) {
  const asset = publicResponsiveImages[src];
  const candidates = asset?.webp ?? [];

  return (
    <picture className={pictureClassName}>
      {candidates.length > 0 ? (
        <source type="image/webp" srcSet={publicImageSrcSet(candidates)} sizes={sizes} />
      ) : null}
      <img
        ref={imageRef}
        src={src}
        alt={alt}
        width={asset?.width}
        height={asset?.height}
        sizes={candidates.length > 0 ? sizes : undefined}
        loading={loading}
        fetchpriority={fetchPriority}
        decoding={decoding}
        onError={onError}
        className={className}
        style={style}
      />
    </picture>
  );
}
