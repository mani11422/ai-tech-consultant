import { createHash, timingSafeEqual } from 'node:crypto';

import type { RequestHandler } from 'express';

import { PasscodeRequired } from '../errors.js';

const digest = (value: string) => createHash('sha256').update(value).digest();

export function requirePasscode(passcode: string | undefined): RequestHandler {
  return (req, _res, next) => {
    const given = req.get('X-Demo-Passcode') ?? '';
    if (req.method !== 'POST' || !passcode || timingSafeEqual(digest(given), digest(passcode))) {
      next();
      return;
    }
    next(new PasscodeRequired('A demo passcode is required.'));
  };
}
