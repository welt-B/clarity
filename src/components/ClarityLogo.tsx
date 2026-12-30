import type { LogoStyle } from "../types";
import monogramSvg from "../assets/logos/monogram.svg";
import classicSvg from "../assets/logos/classic.svg";
import neonSvg from "../assets/logos/neon.svg";
import animeSvg from "../assets/logos/anime.svg";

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

const LOGO_SRC: Record<LogoStyle, string> = {
  monogram: monogramSvg,
  classic: classicSvg,
  neon: neonSvg,
  anime: animeSvg,
};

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
  return (
    <img
      src={LOGO_SRC[style] ?? monogramSvg}
      alt="Clarity"
      width={size}
      height={size}
      draggable={false}
      style={{ width: size, height: size }}
      className={`select-none ${className}`}
    />
  );
}
