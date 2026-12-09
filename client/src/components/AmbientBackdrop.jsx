import { useEffect, useRef, useState } from 'react';

const POSTER_SRC = '/media/flowguard-backdrop-poster.svg';
const VIDEO_MP4_SRC = '/media/gemini_generated_video_14568af0.mp4';

export default function AmbientBackdrop() {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [videoReady, setVideoReady] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const videoRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return undefined;
    }

    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (event) => {
      setPrefersReducedMotion(event.matches);
    };

    setPrefersReducedMotion(mediaQuery.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const showVideo = !prefersReducedMotion && !videoFailed;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#F6F3EC]"
    >
      {/* Static poster fallback */}
      <img
        src={POSTER_SRC}
        alt=""
        className="h-full w-full object-cover object-center opacity-95"
      />

      {/* Subtle looped video when asset is present and reduced motion is off */}
      {showVideo && (
        <video
          ref={videoRef}
          src={VIDEO_MP4_SRC}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster={POSTER_SRC}
          onCanPlay={() => {
            setVideoReady(true);
            videoRef.current?.play().catch(() => {});
          }}
          onError={() => setVideoFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-500 ${
            videoReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Warm light overlay so cards, text, and controls remain crisp */}
      <div className="absolute inset-0 bg-[#F6F3EC]/72 backdrop-blur-[1px]" />
    </div>
  );
}
