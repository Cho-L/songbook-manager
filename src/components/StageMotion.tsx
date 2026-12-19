import type { CSSProperties } from "react";
import { isStageBackdrop, type BookBackdrop } from "../types/bookDesign";
import "./StageMotion.css";

export function StageMotion({ backdrop }: {backdrop: BookBackdrop}) {
  if (!isStageBackdrop(backdrop)) return null;
  return <div className={"stage-motion motion-" + backdrop} aria-hidden="true">
    {Array.from({length: 14}, (_, i) => <i key={i} style={{
      left: (i*37+4)%100+"%", top: (i*29+3)%88+"%",
      animationDelay: -(i*2.37)+"s", animationDuration: (7+i%7)+"s",
      "--dot": (4+i%5*2)+"px",
    } as CSSProperties}/>)}
  </div>;
}
