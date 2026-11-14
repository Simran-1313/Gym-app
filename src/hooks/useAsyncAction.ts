import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { getConnectivity, onReconnect } from '../services/network';
import { kindOf } from '../utils/requestPolicy';
import { userMessage } from '../utils/userMessage';

/**
 * idle → pending → (slow) → success | error | paused.
 * See AnimatedButton's `status` prop, which renders each one.
 */
export type ActionStatus = 'idle' | 'pending' | 'slow' | 'success' | 'error' | 'paused';

/** Still working after this long → "slow" (the connection, not the person, is the problem). */
export const SLOW_AFTER_MS = 4000;
/** How long the success state holds before returning to idle. */
export const SUCCESS_HOLD_MS = 2500;

interface Options {
  /** Keep the success state instead of returning to idle (one-shot actions). */
  holdSuccess?: boolean;
  /** Spoken to screen readers on success / failure. */
  announce?: { success?: string; error?: string };
}

/**
 * Runs one async action with every state a button needs: no double submit,
 * a slow state at 4s, success that holds then resets, failure that stays
 * until the person acts, and a paused state when offline that resumes by
 * itself on reconnect.
 */
export function useAsyncAction<T>(fn: () => Promise<T>, options: Options = {}) {
  const [status, setStatus] = useState<ActionStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const optsRef = useRef(options);
  optsRef.current = options;
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const run = useCallback(async (): Promise<T | undefined> => {
    if (busy.current) return undefined; // no double submit
    if (getConnectivity().hardOffline) {
      setStatus('paused');
      return undefined;
    }
    busy.current = true;
    setError(null);
    setStatus('pending');
    const slowTimer = setTimeout(() => mounted.current && setStatus('slow'), SLOW_AFTER_MS);
    try {
      const result = await fnRef.current();
      if (!mounted.current) return result;
      setStatus('success');
      if (optsRef.current.announce?.success) {
        AccessibilityInfo.announceForAccessibility(optsRef.current.announce.success);
      }
      if (!optsRef.current.holdSuccess) {
        setTimeout(() => mounted.current && setStatus('idle'), SUCCESS_HOLD_MS);
      }
      return result;
    } catch (err) {
      if (!mounted.current) return undefined;
      if (kindOf(err) === 'offline' || getConnectivity().hardOffline) {
        setStatus('paused');
      } else {
        const message = userMessage(err, 'That didn’t go through. Try again.');
        setError(message);
        setStatus('error');
        AccessibilityInfo.announceForAccessibility(optsRef.current.announce?.error ?? message);
      }
      return undefined;
    } finally {
      clearTimeout(slowTimer);
      busy.current = false;
    }
  }, []);

  // Paused because offline → resume automatically once back online.
  useEffect(() => {
    if (status !== 'paused') return undefined;
    return onReconnect(() => {
      run();
    });
  }, [status, run]);

  const reset = useCallback(() => {
    setStatus('idle');
    setError(null);
  }, []);

  return { status, error, run, reset, busy: status === 'pending' || status === 'slow' };
}
