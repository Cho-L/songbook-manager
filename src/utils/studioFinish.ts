import type { CSSProperties } from "react";

export const finishes = {
  prism: "프리즘 라이트",
  brass: "골드 라인",
  pulse: "민트 도트",
};
export type Finish = keyof typeof finishes;

export function isFinish(value:unknown):value is Finish {
  return typeof value==="string" && Object.hasOwn(finishes,value);
}

// Paint inside the existing panel. No layout shifts or full-canvas background in OBS.
export function finishStyle(finish:Finish|undefined, accent:string):CSSProperties {
  if (!isFinish(finish) || !/^#[0-9a-f]{6}$/i.test(accent)) return {};
  switch (finish) {
    case "prism":
      return {
        backgroundImage:`linear-gradient(110deg,${accent}30,transparent 32%,transparent 70%,#9062ff36),
          linear-gradient(110deg,transparent 78%,#ffffff09 78% 82%,transparent 82% 84%,#ffffff0c 84% 85%,transparent 85%)`,
        boxShadow:`inset 4px 0 ${accent},inset 0 1px #ffffff45,inset 0 -1px #af8bff91`,
      };
    case "brass":
      return {
        backgroundImage:`linear-gradient(90deg,transparent,${accent},transparent),linear-gradient(90deg,transparent,${accent}aa,transparent),
          radial-gradient(ellipse at 50% 120%,${accent}24,transparent 70%)`,
        backgroundSize:"80% 2px,80% 2px,100% 100%", backgroundPosition:"center top,center bottom,center",
        backgroundRepeat:"no-repeat",boxShadow:`inset 0 0 0 1px ${accent}44`,
      };
    case "pulse":
      return {
        backgroundImage:`radial-gradient(circle,${accent}27 1px,transparent 1.5px),linear-gradient(115deg,${accent}19,transparent 55%)`,
        backgroundSize:"12px 12px,100% 100%",boxShadow:`inset 0 -3px ${accent},inset 0 0 0 1px ${accent}66`,
      };
  }
}
