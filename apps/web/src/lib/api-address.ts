/** Where the API runs. Read when the site starts, not when it is built. */
export const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
