"use client";

import React from "react";

type MovingBorderButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  borderRadius?: string;
};

function joinClassNames(...items: Array<string | undefined | false>) {
  return items.filter(Boolean).join(" ");
}

export function Button({
  children,
  className,
  borderRadius = "1.75rem",
  disabled,
  ...props
}: MovingBorderButtonProps) {
  return (
    <span className="moving-border-wrap" style={{ borderRadius }}>
      <span className="moving-border-glow" aria-hidden="true" />
      <button
        {...props}
        disabled={disabled}
        className={joinClassNames("moving-border-btn", className, disabled && "moving-border-disabled")}
        style={{ borderRadius }}
      >
        {children}
      </button>
    </span>
  );
}
