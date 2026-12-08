import { useState } from 'react';
import { Gem } from 'lucide-react';

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackLabel,
}: {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#F3EFE5] to-[#E9E2D0] text-[#8C6621] ${className}`}
        aria-label={alt}
      >
        <Gem className="w-6 h-6 opacity-70" />
        {fallbackLabel && (
          <span className="mt-1.5 text-[11px] font-medium text-[#57534E] px-2 text-center truncate max-w-full">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
