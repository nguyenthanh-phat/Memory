/** URL of a file in `public`, wherever the site is hosted. */
export const asset = (path: string): string => `${import.meta.env.BASE_URL}${path}`
