/** Small text helpers shared by the renderer. */
export const slugForId = (value: string) => value.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-');
