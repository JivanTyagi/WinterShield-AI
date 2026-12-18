import { ApiError } from "./errorHandler.js";

// Time out this caller without cancelling a shared provider fetch for other callers.
export async function withinDeadline(req, run) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      const error = new ApiError(504, "REQUEST_TIMEOUT", "Request deadline exceeded. Try again later.");
      controller.abort(error);
      reject(error);
    }, req.app.locals.timeoutMs);
  });
  try {
    return await Promise.race([run(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
