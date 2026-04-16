"use client";

import React from "react";

type LampContainerProps = {
  children: React.ReactNode;
  className?: string;
};

function joinClassNames(...values: Array<string | undefined | false>) {
  return values.filter(Boolean).join(" ");
}

export function LampContainer({ children, className }: LampContainerProps) {
  return (
    <div className={joinClassNames("lamp-root", className)}>
      <div className="lamp-layer" aria-hidden="true">
        <div className="lamp-red-core" />
        <div className="lamp-red-glow" />
        <div className="lamp-red-surface" />
      </div>
      <div className="lamp-content">{children}</div>
    </div>
  );
}
