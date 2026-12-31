export class AppError extends Error {
  constructor(status, message, details = []) {
    super(message);
    this.status = status;
    this.details = details;
  }
}
export function check(ok, status = 400, message = "Invalid request") {
  if (!ok) throw new AppError(status, message);
}
export function found(item) {
  check(item, 404, "Resource not found");
  return item;
}
