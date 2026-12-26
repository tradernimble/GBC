const express = require('express');
const { prisma } = require('../config/prisma');
const { authenticate, authorize } = require('../middleware/auth');
const {
  hashPassword, validateUsername, validatePassword, passwordErrorMessage,
} = require('../utils/credentials');

const router = express.Router();

// passwordHash is deliberately absent: a hash must never leave the server.
const PUBLIC_FIELDS = {
  id: true, firstName: true, lastName: true, username: true, email: true,
  phone: true, isActive: true, lastLogin: true, roleId: true,
  role: { select: { id: true, name: true } },
};

router.get('/roles', authenticate, async (req, res) => {
  try {
    const roles = await prisma.role.findMany({
      where: { isActive: true },
      select: { id: true, name: true, description: true },
      orderBy: { name: 'asc' },
    });
    res.json(roles);
  } catch (err) {
    console.error('Get roles error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Populates the "Relationship Manager" picker on Section 1. Only users who
// actually hold that role belong here — an administrator or an underwriter is
// not a relationship manager and must not be offered as one.
router.get('/relationship-managers', authenticate, async (req, res) => {
  try {
    const users = await prisma.user.findMany({
      where: { isActive: true, role: { name: 'Relationship Manager' } },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
    res.json(users.map(u => ({ id: u.id, full_name: `${u.firstName} ${u.lastName}` })));
  } catch (err) {
    console.error('Get RMs error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// The staff directory is Admin-only: it lists every account on the system.
router.get('/', authenticate, authorize('Admin'), async (req, res) => {
  try {
    const users = await prisma.user.findMany({
      select: PUBLIC_FIELDS,
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
    res.json(users.map(u => ({
      id: u.id,
      first_name: u.firstName,
      last_name: u.lastName,
      username: u.username,
      email: u.email,
      phone: u.phone,
      is_active: u.isActive,
      last_login: u.lastLogin,
      role_id: u.roleId,
      role_name: u.role?.name,
    })));
  } catch (err) {
    console.error('Get users error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Creating accounts is restricted to Admin. There is no public sign-up route:
// an account exists only because an administrator made it.
router.post('/', authenticate, authorize('Admin'), async (req, res) => {
  try {
    const { firstName, lastName, username, email, phone, password, roleId } = req.body;

    if (!firstName || !lastName || !username || !password || !roleId) {
      return res.status(400).json({
        error: 'First name, last name, username, password and role are required',
      });
    }

    const nameCheck = validateUsername(username);
    if (!nameCheck.valid) {
      return res.status(400).json({ error: nameCheck.errors[0], details: nameCheck.errors });
    }

    const passwordCheck = validatePassword(password, {
      username: nameCheck.value, firstName, lastName,
    });
    if (!passwordCheck.valid) {
      return res.status(400).json({
        error: passwordErrorMessage(passwordCheck.errors),
        details: passwordCheck.errors,
      });
    }

    const user = await prisma.user.create({
      data: {
        firstName, lastName,
        username: nameCheck.value,
        email: email ? String(email).toLowerCase() : null,
        phone: phone || null,
        passwordHash: await hashPassword(password),
        roleId: Number(roleId),
      },
      select: { id: true, username: true },
    });

    console.log(`User ${user.username} created by ${req.user.username}`);
    res.status(201).json({ id: user.id, username: user.username, message: 'User created' });
  } catch (err) {
    if (err.code === 'P2002') return res.status(409).json({ error: duplicateMessage(err) });
    console.error('Create user error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/:id', authenticate, authorize('Admin'), async (req, res) => {
  try {
    const { firstName, lastName, username, email, phone, roleId, isActive, password } = req.body;

    const target = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!target) return res.status(404).json({ error: 'User not found' });

    const data = {};
    if (firstName !== undefined) data.firstName = firstName;
    if (lastName !== undefined) data.lastName = lastName;
    if (email !== undefined) data.email = email ? String(email).toLowerCase() : null;
    if (phone !== undefined) data.phone = phone || null;

    if (username !== undefined) {
      const nameCheck = validateUsername(username);
      if (!nameCheck.valid) {
        return res.status(400).json({ error: nameCheck.errors[0], details: nameCheck.errors });
      }
      data.username = nameCheck.value;
    }

    // Two ways to strip an account of its admin powers — deactivating it and
    // moving it off the Admin role. Both have to be checked, or the last
    // administrator can lock every user out of user management.
    const targetRole = await prisma.role.findUnique({ where: { id: target.roleId ?? -1 } });
    const targetIsAdmin = targetRole?.name === 'Admin';
    const losingAdmin =
      (isActive === false && target.isActive) ||
      (roleId !== undefined && Number(roleId) !== target.roleId);

    if (targetIsAdmin && losingAdmin) {
      const activeAdmins = await prisma.user.count({
        where: { isActive: true, role: { name: 'Admin' } },
      });
      if (activeAdmins <= 1) {
        return res.status(400).json({
          error: 'This is the last active administrator. Give another user the Admin role first.',
        });
      }
    }

    if (roleId !== undefined) data.roleId = Number(roleId);

    if (isActive !== undefined) {
      // Deactivating yourself logs you out mid-session with no way back in.
      if (!isActive && target.id === req.user.id) {
        return res.status(400).json({ error: 'You cannot deactivate your own account' });
      }
      data.isActive = Boolean(isActive);
    }

    if (password) {
      const check = validatePassword(password, {
        username: data.username ?? target.username,
        firstName: data.firstName ?? target.firstName,
        lastName: data.lastName ?? target.lastName,
      });
      if (!check.valid) {
        return res.status(400).json({ error: passwordErrorMessage(check.errors), details: check.errors });
      }
      data.passwordHash = await hashPassword(password);
    }

    await prisma.user.update({ where: { id: req.params.id }, data });
    res.json({ message: 'User updated' });
  } catch (err) {
    if (err.code === 'P2002') return res.status(409).json({ error: duplicateMessage(err) });
    if (err.code === 'P2025') return res.status(404).json({ error: 'User not found' });
    console.error('Update user error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/** Turns a Prisma unique-constraint error into a message naming the field. */
function duplicateMessage(err) {
  const fields = err.meta?.target ?? [];
  if (fields.includes('username')) return 'That username is already taken';
  if (fields.includes('email')) return 'That email address is already registered';
  return 'That value is already in use';
}

module.exports = router;
