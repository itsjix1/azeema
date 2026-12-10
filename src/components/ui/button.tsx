import type { ComponentProps } from "react";

const variants = {
  primary: "border-cocoa bg-cocoa text-cream hover:border-cocoa-dark hover:bg-cocoa-dark",
  secondary: "border-cocoa text-cocoa hover:bg-sand",
};

const sizes = {
  sm: "px-4 text-sm",
  md: "px-6 text-base",
};

type StyleProps = {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
};

type ButtonProps = StyleProps &
  (
    | (ComponentProps<"button"> & { href?: undefined })
    | (ComponentProps<"a"> & { href: string })
  );

/** Renders a link when `href` is given, otherwise a button. */
export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: ButtonProps) {
  const classes = `inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`;

  if (props.href !== undefined) {
    return <a className={classes} {...props} />;
  }
  return <button type="button" className={classes} {...props} />;
}
