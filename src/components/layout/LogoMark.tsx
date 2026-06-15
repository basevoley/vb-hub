import Image from 'next/image';

interface LogoMarkProps {
  size?: number;
  className?: string;
}

export function LogoMark({ size = 32, className }: LogoMarkProps) {
  return (
    <Image
      src="/basevoley3-width_50.webp"
      alt="BaseVoley logo"
      width={size}
      height={size}
      className={className}
      priority
    />
  );
}
