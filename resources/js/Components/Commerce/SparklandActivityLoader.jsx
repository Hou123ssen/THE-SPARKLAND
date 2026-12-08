import "./SparklandActivityLoader.css";

const SIZE_NAMES = new Set(["sm", "md", "lg"]);

/**
 * Small, local-activity indicator. Keep this separate from the full-screen
 * InitialLoader: this component is intended for request and action waiting UI.
 */
export default function SparklandActivityLoader({ size = "sm", label = "Loading", className = "" }) {
  const safeSize = SIZE_NAMES.has(size) ? size : "sm";

  return (
    <span
      className={`sparkland-activity-loader sparkland-activity-loader--${safeSize}${className ? ` ${className}` : ""}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={label}
      data-sparkland-activity-loader
      data-loader-size={safeSize}
    >
      <span className="sparkland-activity-loader__label">{label}</span>
      {[0, 1, 2].map((index) => (
        <img
          key={index}
          className="sparkland-activity-loader__icon"
          src="/images/brand/sparkland-loader-icon.png"
          width="463"
          height="506"
          alt=""
          aria-hidden="true"
          draggable="false"
          style={{ "--sparkland-activity-index": index }}
        />
      ))}
    </span>
  );
}
