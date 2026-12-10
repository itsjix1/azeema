import { notFound } from "next/navigation";

// There is nothing to validate in a page that is never found.
export const instant = false;

// The proxy shows this page in place of a city or category that does not
// exist. Because it is prerendered, its status is 404.
export default function ExploreNotFoundPage() {
  notFound();
}
