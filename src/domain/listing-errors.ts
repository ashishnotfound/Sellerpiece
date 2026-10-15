export const listingError = (message: string, status = 409) =>
  Object.assign(new Error(message), { status });
