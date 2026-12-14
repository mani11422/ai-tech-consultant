export type ServiceName = 'knowledge' | 'inbox' | 'scoping';

export const serviceLabels: Record<ServiceName, string> = {
  knowledge: 'Knowledge',
  inbox: 'Inbox',
  scoping: 'Scoping',
};

export class PasscodeRequired extends Error {
  constructor(readonly service: ServiceName) {
    super(`${service} requires a passcode`);
    this.name = 'PasscodeRequired';
  }
}

// Network failure, timeout or 5xx: the service is not answering.
export class ServiceUnavailable extends Error {
  constructor(
    readonly service: ServiceName,
    readonly status?: number,
  ) {
    super(`${service} unavailable${status ? ` (${String(status)})` : ''}`);
    this.name = 'ServiceUnavailable';
  }
}

// The service answered with a 4xx other than 401.
export class RequestRejected extends Error {
  constructor(
    readonly service: ServiceName,
    readonly status: number,
    readonly detail: string,
  ) {
    super(`${service} rejected the request (${String(status)}): ${detail}`);
    this.name = 'RequestRejected';
  }
}

// The service answered 2xx but the body does not match the contract this app was built for.
export class ContractMismatch extends Error {
  constructor(
    readonly service: ServiceName,
    readonly path: string,
    readonly issues: string,
  ) {
    super(`${service} ${path} response does not match the contract: ${issues}`);
    this.name = 'ContractMismatch';
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ServiceUnavailable) {
    return `${serviceLabels[error.service]} service unavailable.`;
  }
  if (error instanceof RequestRejected) {
    return `${serviceLabels[error.service]} service rejected the request (${String(error.status)}). ${error.detail}`;
  }
  if (error instanceof ContractMismatch) {
    return `${serviceLabels[error.service]} service sent a response this app does not understand.`;
  }
  if (error instanceof PasscodeRequired) {
    return 'A passcode is required.';
  }
  return 'Something failed in the app itself. Reload the page.';
}

// A passcode failure is retryable because the gate collects the passcode first.
export function isRetryable(error: unknown): boolean {
  return error instanceof ServiceUnavailable || error instanceof PasscodeRequired;
}
