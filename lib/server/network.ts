import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';

/**
 * Node's fetch tries each resolved address for only 250ms before moving on, so on high-latency
 * links (VPNs: ~400ms to connect) every request fails with ETIMEDOUT while curl works fine.
 * Import this once at the start of every Node entry point (worker, CLIs, Next.js instrumentation).
 */
setDefaultAutoSelectFamilyAttemptTimeout(2_000);
