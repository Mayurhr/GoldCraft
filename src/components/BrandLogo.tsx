export function BrandLogo({
  size = 'md',
  tone = 'light',
}: {
  size?: 'sm' | 'md' | 'lg';
  tone?: 'light' | 'dark';
}) {
  const iconDim = size === 'sm' ? 'w-6 h-6' : size === 'lg' ? 'w-9 h-9' : 'w-7 h-7';
  const textSize = size === 'sm' ? 'text-xl' : size === 'lg' ? 'text-3xl' : 'text-2xl';
  const textColor = tone === 'light' ? 'text-[#FAF8F3]' : 'text-[#111110]';
  const strokeColor = tone === 'light' ? '#D4AF5A' : '#A67C2E';

  return (
    <span className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      <svg
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconDim} shrink-0`}
        aria-hidden="true"
      >
        <path
          d="M18 3L32 14L18 33L4 14L18 3Z"
          stroke={strokeColor}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M4 14H32"
          stroke={strokeColor}
          strokeWidth="1.2"
        />
        <path
          d="M18 3L11.5 14L18 33L24.5 14L18 3Z"
          stroke={strokeColor}
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <path
          d="M11.5 14L9.5 9.6M24.5 14L26.5 9.6"
          stroke={strokeColor}
          strokeWidth="1"
        />
      </svg>
      <span className={`font-display font-semibold tracking-wide leading-none ${textSize} ${textColor}`}>
        GoldCraft
      </span>
    </span>
  );
}
