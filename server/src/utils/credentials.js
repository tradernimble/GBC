/**
 * Username and password rules.
 *
 * One module so the login route, the admin "add user" route, the password-reset
 * route and the seed all enforce exactly the same thing. Each bank can tighten
 * the length and complexity through environment variables without a code change.
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const MIN_LENGTH = Number(process.env.PASSWORD_MIN_LENGTH) || 12;

// bcrypt hashes only the first 72 BYTES of its input and silently discards the
// rest, so two long passwords sharing a 72-byte prefix would both unlock the
// account. Reject anything longer instead of letting it be truncated.
const MAX_BYTES = 72;

const REQUIRE_UPPER = process.env.PASSWORD_REQUIRE_UPPERCASE !== 'false';
const REQUIRE_LOWER = process.env.PASSWORD_REQUIRE_LOWERCASE !== 'false';
const REQUIRE_DIGIT = process.env.PASSWORD_REQUIRE_DIGIT !== 'false';
const REQUIRE_SYMBOL = process.env.PASSWORD_REQUIRE_SYMBOL !== 'false';

// Not a breach corpus — just the handful that get typed when someone is in a
// hurry. A production deployment should check against a real breached-password
// list (for example the Have I Been Pwned range API).
const WEAK_PASSWORDS = new Set([
  'password', 'password1', 'password123', 'passw0rd', 'p@ssw0rd', 'p@ssword',
  'welcome', 'welcome1', 'welcome123', 'qwerty', 'qwerty123', 'letmein',
  'admin', 'admin123', 'administrator', 'changeme', 'changeit', 'secret',
  'iloveyou', 'monkey', 'dragon', 'sunshine', 'football', 'baseball',
  '12345678', '123456789', '1234567890', '123123123', '11111111', '00000000',
  'abc12345', 'test1234', 'bank1234', 'loan1234', 'default', 'temp1234',
]);

/** Human-readable policy, shown in the UI so the rules are not a guessing game. */
const PASSWORD_RULES = [
  `At least ${MIN_LENGTH} characters`,
  REQUIRE_UPPER && 'an uppercase letter',
  REQUIRE_LOWER && 'a lowercase letter',
  REQUIRE_DIGIT && 'a number',
  REQUIRE_SYMBOL && 'a symbol',
].filter(Boolean).join(', ') + '. Must not repeat your name or username.';

const USERNAME_MIN = 3;
const USERNAME_MAX = 30;

// Starts with a letter or digit; letters, digits, dot, underscore and hyphen
// thereafter. Keeps usernames safe to show in logs, URLs and CSV exports.
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;

const RESERVED_USERNAMES = new Set([
  'root', 'system', 'superuser', 'sysadmin', 'postmaster', 'webmaster',
  'null', 'undefined', 'anonymous', 'me', 'self', 'api', 'support',
]);

/** Usernames are compared case-insensitively, so store and match them folded. */
function normalizeUsername(value) {
  return String(value ?? '').trim().toLowerCase();
}

/**
 * @returns {{ valid: boolean, errors: string[], value: string }}
 */
function validateUsername(raw) {
  const value = normalizeUsername(raw);
  const errors = [];

  if (!value) {
    return { valid: false, errors: ['Username is required'], value };
  }
  if (value.length < USERNAME_MIN || value.length > USERNAME_MAX) {
    errors.push(`Username must be ${USERNAME_MIN}-${USERNAME_MAX} characters`);
  }
  if (!USERNAME_PATTERN.test(value)) {
    errors.push('Username may contain only letters, numbers, dot, underscore and hyphen, and must start with a letter or number');
  }
  if (RESERVED_USERNAMES.has(value)) {
    errors.push('That username is reserved');
  }

  return { valid: errors.length === 0, errors, value };
}

/**
 * True when the password is a known-weak one, or a known-weak one wearing the
 * usual disguise. "Password123!" must fail for the same reason "password" does:
 * decorating a guessable word with a digit and a symbol satisfies a complexity
 * rule without making the password any harder to guess.
 */
function isWeak(lower) {
  const candidates = new Set([
    lower,
    lower.replace(/[^a-z0-9]/g, ''),      // Password123! -> password123
    lower.replace(/[^a-z]/g, ''),         // Password123! -> password
    lower.replace(/[^a-z0-9]/g, '')       // p@ssw0rd1 -> leet folded below
      .replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e')
      .replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't'),
  ]);

  for (const candidate of candidates) {
    if (candidate && WEAK_PASSWORDS.has(candidate)) return true;
    // Also catch a weak base with digits tacked on: "welcome2026".
    if (candidate && WEAK_PASSWORDS.has(candidate.replace(/\d+$/, ''))) return true;
  }
  return false;
}

/**
 * @param {string} password
 * @param {{ username?: string, firstName?: string, lastName?: string }} identity
 *        Checked so a password cannot simply restate who the user is.
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validatePassword(password, identity = {}) {
  const errors = [];

  if (typeof password !== 'string' || password.length === 0) {
    return { valid: false, errors: ['Password is required'] };
  }

  if (password.length < MIN_LENGTH) {
    errors.push(`be at least ${MIN_LENGTH} characters long`);
  }
  if (Buffer.byteLength(password, 'utf8') > MAX_BYTES) {
    errors.push(`be no longer than ${MAX_BYTES} bytes`);
  }
  if (password !== password.trim()) {
    errors.push('not start or end with a space');
  }
  if (REQUIRE_LOWER && !/[a-z]/.test(password)) {
    errors.push('contain a lowercase letter');
  }
  if (REQUIRE_UPPER && !/[A-Z]/.test(password)) {
    errors.push('contain an uppercase letter');
  }
  if (REQUIRE_DIGIT && !/[0-9]/.test(password)) {
    errors.push('contain a number');
  }
  if (REQUIRE_SYMBOL && !/[^A-Za-z0-9]/.test(password)) {
    errors.push('contain a symbol');
  }
  if (/^(.)\1+$/.test(password)) {
    errors.push('not be the same character repeated');
  }

  const lower = password.toLowerCase();

  if (isWeak(lower)) {
    errors.push('not be a commonly used password');
  }

  // A password that contains the username or either name is guessable by
  // anyone holding the staff directory.
  for (const [label, part] of [
    ['username', identity.username],
    ['first name', identity.firstName],
    ['last name', identity.lastName],
  ]) {
    const needle = String(part ?? '').trim().toLowerCase();
    if (needle.length >= 3 && lower.includes(needle)) {
      errors.push(`not contain your ${label}`);
    }
  }

  return { valid: errors.length === 0, errors };
}

// Work factor for bcrypt. Higher is slower to verify and slower to crack;
// raise it as hardware improves. 12 is roughly 250 ms on current servers.
const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS) || 12;

/** The only place a password is turned into a hash. Plain text is never stored. */
function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

/** Collapses the failures into one sentence suitable for an API error body. */
function passwordErrorMessage(errors) {
  if (errors.length === 1 && !errors[0].startsWith('be ') && !errors[0].startsWith('contain ') && !errors[0].startsWith('not ')) {
    return errors[0];
  }
  return `Password must ${errors.join(', ')}.`;
}

/**
 * A random password that satisfies the policy above: at least one of each
 * character class, and never shorter than 16 or the configured minimum.
 * Ambiguous characters (0/O, 1/l/I) are left out so it can be read off a
 * terminal and typed without mistakes.
 */
function generatePassword() {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digit = '23456789';
  const symbol = '!@#$%^&*?-_';
  const all = upper + lower + digit + symbol;
  const pick = (set) => set[crypto.randomInt(set.length)];

  const chars = [pick(upper), pick(lower), pick(digit), pick(symbol)];
  while (chars.length < Math.max(16, MIN_LENGTH)) chars.push(pick(all));

  // Fisher-Yates, so the guaranteed characters are not always in front.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

module.exports = {
  MIN_LENGTH,
  BCRYPT_ROUNDS,
  PASSWORD_RULES,
  hashPassword,
  normalizeUsername,
  validateUsername,
  validatePassword,
  passwordErrorMessage,
  generatePassword,
};
