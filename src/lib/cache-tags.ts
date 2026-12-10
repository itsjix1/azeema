// What the public pages keep in caches, and changes have to mark as outdated.

/** The public page of a vendor, its rating and its reviews. */
export const vendorTag = (slug: string) => `vendor:${slug}`;

/** Those of every vendor. A ban can affect any of them. */
export const allVendorsTag = "vendors";

/** The names of categories and cities, wherever they are shown. */
export const taxonomyTag = "taxonomy";
