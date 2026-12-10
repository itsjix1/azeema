import type { ComponentProps } from "react";

const tones = {
  cream: "bg-cream",
  sand: "bg-sand",
};

type CardProps = ComponentProps<"div"> & { tone?: keyof typeof tones };

export function Card({ tone = "cream", className = "", ...props }: CardProps) {
  return (
    <div
      className={`overflow-hidden rounded-2xl border border-line ${tones[tone]} ${className}`}
      {...props}
    />
  );
}
