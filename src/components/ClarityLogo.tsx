import type { LogoStyle } from "../types";

export const LOGO_STYLES: Array<{
  id: LogoStyle;
  name: string;
  desc: string;
}> = [
  { id: "monogram", name: "清透字标", desc: "融合 Clarity 首字母 C 与棱镜折射感" },
  { id: "classic", name: "商务专业", desc: "稳重蓝底双卡片，简约克制" },
  { id: "neon", name: "棱镜炫酷", desc: "暗夜紫青霓虹光效，科技感十足" },
  { id: "anime", name: "萌系二次元", desc: "樱粉晴空渐变与星光萌耳气泡" },
];

interface ClarityLogoProps {
  style?: LogoStyle;
  size?: number;
  className?: string;
}

export function ClarityLogo({
  style = "monogram",
  size = 28,
  className = "",
}: ClarityLogoProps) {
  if (style === "classic") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        className={className}
      >
        <defs>
          <linearGradient id="cl-classic-bg" x1="0" y1="0" x2="64" y2="64">
            <stop offset="0%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#cl-classic-bg)" />
        <rect x="14" y="16" width="24" height="22" rx="6" fill="#FFFFFF" fillOpacity="0.28" />
        <rect x="26" y="26" width="24" height="22" rx="6" fill="#FFFFFF" fillOpacity="0.96" />
        <path
          d="M32 34h12M32 40h8"
          stroke="#2563EB"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M20 25h9M24.5 21v12"
          stroke="#FFFFFF"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (style === "neon") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        className={className}
      >
        <defs>
          <linearGradient id="cl-neon-bg" x1="0" y1="0" x2="64" y2="64">
            <stop offset="0%" stopColor="#0F172A" />
            <stop offset="100%" stopColor="#1E1B4B" />
          </linearGradient>
          <linearGradient id="cl-neon-ring" x1="12" y1="12" x2="52" y2="52">
            <stop offset="0%" stopColor="#22D3EE" />
            <stop offset="50%" stopColor="#818CF8" />
            <stop offset="100%" stopColor="#F472B6" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#cl-neon-bg)" />
        <rect
          x="3"
          y="3"
          width="58"
          height="58"
          rx="15"
          stroke="url(#cl-neon-ring)"
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />
        <path
          d="M44 21.5A15.5 15.5 0 1 0 44 42.5"
          stroke="url(#cl-neon-ring)"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d="M39 27L42 32L39 37L34 32Z"
          fill="#22D3EE"
        />
        <circle cx="46" cy="18" r="2.2" fill="#F472B6" />
      </svg>
    );
  }

  if (style === "anime") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        className={className}
      >
        <defs>
          <linearGradient id="cl-anime-bg" x1="0" y1="0" x2="64" y2="64">
            <stop offset="0%" stopColor="#F9A8D4" />
            <stop offset="55%" stopColor="#C4B5FD" />
            <stop offset="100%" stopColor="#7DD3FC" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="18" fill="url(#cl-anime-bg)" />
        {/* 圆润萌耳气泡 */}
        <path
          d="M17 24L20 12L29 19H35L44 12L47 24C49.5 27.5 50 32.5 50 37C50 45.5 42 50 32 50C22 50 14 45.5 14 37C14 32.5 14.5 27.5 17 24Z"
          fill="#FFFFFF"
          fillOpacity="0.96"
        />
        {/* 小耳朵内粉 */}
        <path d="M21 21L22 15.5L26.5 19Z" fill="#FBCFE8" />
        <path d="M43 21L42 15.5L37.5 19Z" fill="#FBCFE8" />
        {/* 眼睛 & 腮红 & 微笑 */}
        <circle cx="25" cy="34" r="2.6" fill="#334155" />
        <circle cx="39" cy="34" r="2.6" fill="#334155" />
        <circle cx="24" cy="33" r="0.9" fill="#FFFFFF" />
        <circle cx="38" cy="33" r="0.9" fill="#FFFFFF" />
        <ellipse cx="20.5" cy="38.5" rx="3" ry="1.8" fill="#F9A8D4" fillOpacity="0.7" />
        <ellipse cx="43.5" cy="38.5" rx="3" ry="1.8" fill="#F9A8D4" fillOpacity="0.7" />
        <path
          d="M28.5 39C29.8 41.2 34.2 41.2 35.5 39"
          stroke="#475569"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* 顶部小星光 */}
        <path
          d="M52 10L53.2 13.5L56.5 14.5L53.2 15.5L52 19L50.8 15.5L47.5 14.5L50.8 13.5Z"
          fill="#FFFFFF"
        />
      </svg>
    );
  }

  // 默认：monogram（清透字标 · Clarity）
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
    >
      <defs>
        <linearGradient id="cl-mono-bg" x1="0" y1="0" x2="64" y2="64">
          <stop offset="0%" stopColor="#0EA5E9" />
          <stop offset="50%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
        <linearGradient id="cl-mono-sheen" x1="8" y1="8" x2="56" y2="56">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.38" />
          <stop offset="60%" stopColor="#FFFFFF" stopOpacity="0.04" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#cl-mono-bg)" />
      <path d="M2 18C2 9.163 9.163 2 18 2H46L14 62H18C9.163 62 2 54.837 2 46V18Z" fill="url(#cl-mono-sheen)" />
      {/* 几何 Clarity C */}
      <path
        d="M42.5 22.2A14.8 14.8 0 1 0 42.5 41.8"
        stroke="#FFFFFF"
        strokeWidth="6.4"
        strokeLinecap="round"
      />
      {/* 棱镜光点 */}
      <path
        d="M44 13L45.6 17.4L50 19L45.6 20.6L44 25L42.4 20.6L38 19L42.4 17.4Z"
        fill="#BAE6FD"
      />
    </svg>
  );
}
