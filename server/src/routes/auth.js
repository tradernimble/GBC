const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { prisma } = require('../config/prisma');
const { authenticate } = require('../middleware/auth');
const { loginRateLimit } = require('../middleware/loginRateLimit');
const {
  normalizeUsername, validatePassword, passwordErrorMessage, hashPassword, PASSWORD_RULES,
} = require('../utils/credentials');

const router = express.Router();

// A bcrypt hash of a throwaway value. When the username does not exist we still
// run one comparison against it, so a missing account and a wrong password take
// the same time — otherwise response timing reveals which usernames are real.
const DUMMY_HASH = bcrypt.hashSync('timing-equalizer', 10);

router.post('/login', loginRateLimit, async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    const user = await prisma.user.findFirst({
      where: { username: normalizeUsername(username), isActive: true },
      include: { role: true },
    });

    const matches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);

    if (!user || !matches) {
      req.recordLoginFailure?.();
      // One message for both cases: never confirm that a username exists.
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    req.clearLoginFailures?.();
    await prisma.user.update({ where: { id: user.id }, data: { lastLogin: new Date() } });

    const token = jwt.sign(
      { userId: user.id, role: user.role?.name },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
    );

    res.json({
      token,
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        email: user.email,
        phone: user.phone,
        role: user.role?.name,
        permissions: user.role?.permissions ?? [],
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/me', authenticate, (req, res) => {
  res.json({
    id: req.user.id,
    firstName: req.user.firstName,
    lastName: req.user.lastName,
    username: req.user.username,
    email: req.user.email,
    role: req.user.roleName,
    permissions: req.user.permissions,
  });
});

/** The password policy, so the sign-in and user forms can state the rules. */
router.get('/password-policy', (req, res) => {
  res.json({ rules: PASSWORD_RULES });
});

router.put('/change-password', authenticate, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!currentPassword || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      return res.status(400).json({ error: 'Current password is incorrect' });
    }

    const check = validatePassword(newPassword, {
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName,
    });
    if (!check.valid) {
      return res.status(400).json({ error: passwordErrorMessage(check.errors), details: check.errors });
    }

    if (await bcrypt.compare(newPassword, user.passwordHash)) {
      return res.status(400).json({ error: 'The new password must be different from the current one' });
    }

    await prisma.user.update({
      where: { id: req.user.id },
      data: { passwordHash: await hashPassword(newPassword) },
    });
    res.json({ message: 'Password changed' });
  } catch (err) {
    console.error('Password change error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
