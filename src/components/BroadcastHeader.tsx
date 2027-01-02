import type { ReactNode } from "react";
import "./BroadcastHeader.css";

export function BroadcastHeader({ title, description, children }: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <header className="broadcast-heading">
      <span className="studio-record" aria-hidden="true" />
      <div className="broadcast-name">
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="broadcast-wave" aria-hidden="true" />
      <div className="broadcast-shortcuts">{children}</div>
    </header>
  );
}
