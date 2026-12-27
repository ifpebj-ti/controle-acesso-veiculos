import type { PaperAuthor } from "./paperReconciliationService";

/** The same limit of the text that the server keeps. */
export const authorLimit = 120;

export interface AuthorOption extends PaperAuthor {
  /** What is saved as the author of the sheet. */
  value: string;
}

/** The name goes to the line. Two people with one name also need the profile. */
export function authorOptions(authors: PaperAuthor[]): AuthorOption[] {
  const key = (name: string) => name.trim().toLocaleLowerCase("pt-BR");
  const options = authors.map((author) => {
    const repeated =
      authors.filter(({ name }) => key(name) === key(author.name)).length > 1;
    const suffix = repeated ? ` (${author.profile})` : "";
    const name = author.name.trim().slice(0, authorLimit - suffix.length);
    return { ...author, value: `${name.trim()}${suffix}` };
  });
  // Same name and same profile cannot be told apart in the saved text.
  return options.filter(
    ({ value }, index) =>
      options.findIndex((option) => option.value === value) === index,
  );
}
