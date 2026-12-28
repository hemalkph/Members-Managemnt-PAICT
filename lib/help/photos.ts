/** The private bucket for photos from the student form: one photo for an issue, named after it. */
export const PHOTOS = "issue-photos";
export const photoPath = (issue: string) => `${issue}.jpg`;
