import { notFound } from "next/navigation";

// There is nothing to validate in a page that is never found.
export const instant = false;

// Any address that no other page has, so that it gets the 404 page in the
// right language.
export default function UnknownPage() {
  notFound();
}
