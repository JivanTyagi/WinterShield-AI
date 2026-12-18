// Only the local Express tests need real fetch. Provider tests supply mocks.
const localFetch = globalThis.fetch;

globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1") {
    throw new Error("External fetch blocked in Vitest. Mock the provider response.");
  }
  return localFetch(input, { ...options, redirect: "error" });
};
