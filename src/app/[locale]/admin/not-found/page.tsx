import { notFound } from "next/navigation";

// There is nothing to validate in a page that is never found.
export const instant = false;

// The proxy shows this page to everyone who is not an admin, in place of the
// admin panel. Because it is prerendered, its status is 404.
export default function AdminNotFoundPage() {
  notFound();
}
