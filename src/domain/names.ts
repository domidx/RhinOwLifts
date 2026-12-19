/** Exercises are matched across plans by name, because their ids differ between plans. */
export const exerciseKey = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, ' ');
