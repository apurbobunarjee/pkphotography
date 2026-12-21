import { Camera } from 'lucide-react';
import { useEffect, useState } from 'react';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  fallbackTitle?: string;
  loading?: 'lazy' | 'eager';
  decoding?: 'async' | 'sync' | 'auto';
  width?: number;
  height?: number;
  onLoad?: React.ReactEventHandler<HTMLImageElement>;
}

export function ResilientImage({
  src,
  alt,
  className = '',
  style,
  fallbackTitle,
  loading = 'lazy',
  decoding = 'async',
  width,
  height,
  onLoad,
}: ResilientImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#141414] text-white/80 p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Camera className="w-8 h-8 text-[#E9B949] mb-3" strokeWidth={1.5} />
        <p className="font-serif-en text-sm tracking-wide text-white/90">
          {fallbackTitle || alt}
        </p>
        <span className="text-xs text-[#E9B949] mt-1 font-bn">পিকে ফটোগ্রাফি</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      decoding={decoding}
      referrerPolicy="no-referrer"
      onLoad={onLoad}
      onError={() => setFailed(true)}
      className={className}
      style={style}
    />
  );
}
