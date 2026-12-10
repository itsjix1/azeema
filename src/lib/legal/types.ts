/** Paragraphs, and lists of points. */
type Section = { title: string; body: (string | string[])[] };
type Text = { intro: string; sections: Section[] };

export type LegalDocument = { updated: string; ar: Text; en: Text };
