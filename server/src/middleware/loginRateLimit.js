/**
 * Throttles failed sign-in attempts.
 *
 * Counts failures per username and per client IP separately: the username
 * counter stops one account being guessed at from many addresses, the IP
 * counter stops one address working through many accounts.
 *
 * State lives in this process's memory, so it resets on restart and is NOT
 * shared between instances. Running more than one API container means moving
 * this to Redis or to the load balancer.
 */

const MAX_ATTEMPTS = Number(process.env.LOGIN_MAX_ATTEMPTS) || 5;

// A whole branch office can share one public IP, so the per-address limit has
// to be far looser than the per-account one or a few typos from one colleague
// would lock out everybody. It is a backstop against bulk guessing, not a
// per-person limit.
const MAX_ATTEMPTS_PER_IP = Number(process.env.LOGIN_MAX_ATTEMPTS_PER_IP) || MAX_ATTEMPTS * 10;

const WINDOW_MS = (Number(process.env.LOGIN_WINDOW_MINUTES) || 15) * 60 * 1000;
const SWEEP_MS = 5 * 60 * 1000;

/** @type {Map<string, { count: number, firstAt: number }>} */
const attempts = new Map();

function keyFor(scope, value) {
  return `${scope}:${String(value ?? '').toLowerCase()}`;
}

function currentEntry(key, now) {
  const entry = attempts.get(key);
  if (!entry || now - entry.firstAt > WINDOW_MS) return null;
  return entry;
}

function retryAfterSeconds(entry, now) {
  return Math.max(1, Math.ceil((entry.firstAt + WINDOW_MS - now) / 1000));
}

/** Express middleware: blocks the request when either counter is exhausted. */
function loginRateLimit(req, res, next) {
  const now = Date.now();
  const limits = [
    { key: keyFor('ip', req.ip), max: MAX_ATTEMPTS_PER_IP },
    { key: keyFor('user', req.body?.username), max: MAX_ATTEMPTS },
  ];
  const keys = limits.map(l => l.key);

  for (const { key, max } of limits) {
    const entry = currentEntry(key, now);
    if (entry && entry.count >= max) {
      const seconds = retryAfterSeconds(entry, now);
      res.set('Retry-After', String(seconds));
      return res.status(429).json({
        error: `Too many failed sign-in attempts. Try again in ${Math.ceil(seconds / 60)} minute(s).`,
      });
    }
  }

  // Let the route report the outcome: only failures should count.
  req.recordLoginFailure = () => {
    for (const key of keys) {
      const entry = currentEntry(key, now);
      if (entry) entry.count += 1;
      else attempts.set(key, { count: 1, firstAt: now });
    }
  };
  req.clearLoginFailures = () => keys.forEach(key => attempts.delete(key));

  next();
}

// Drop expired counters so the map cannot grow without bound.
const sweep = setInterval(() => {
  const cutoff = Date.now() - WINDOW_MS;
  for (const [key, entry] of attempts) {
    if (entry.firstAt < cutoff) attempts.delete(key);
  }
}, SWEEP_MS);
sweep.unref();

module.exports = { loginRateLimit, MAX_ATTEMPTS, MAX_ATTEMPTS_PER_IP };
