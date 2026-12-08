// A problem with the exports or settings that the user can fix. The
// converter prints only its message (no stack trace) and exits with 1.
export class ConvertError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConvertError';
  }
}
