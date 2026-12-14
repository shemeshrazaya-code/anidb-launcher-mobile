/** 18+ content is opt-in. New installs and unset storage stay off. */
export const ADULT_CONTENT_DEFAULT = false;

/**
 * AniList `isAdult` variable.
 * `false` excludes adult titles. `null` removes the filter so adult titles
 * are included with everything else. `true` would be adult-only, which is
 * wrong for a mixed search.
 */
export function anilistIsAdultVariable(includeAdult: boolean): boolean | null {
  return includeAdult ? null : false;
}

export function excludeAdult<T extends { isAdult?: boolean }>(items: T[], showAdult: boolean): T[] {
  if (showAdult) return items;
  return items.filter((item) => !item.isAdult);
}

export function onlyAdult<T extends { isAdult?: boolean }>(items: T[]): T[] {
  return items.filter((item) => item.isAdult === true);
}

export function filterCategories<T extends { adult?: boolean }>(
  categories: T[],
  showAdult: boolean,
): T[] {
  if (showAdult) return categories;
  return categories.filter((category) => !category.adult);
}
