const jwt = require('jsonwebtoken');
const { prisma } = require('../config/prisma');

async function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const token = header.slice(7);
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await prisma.user.findFirst({
      where: { id: decoded.userId, isActive: true },
      include: { role: true },
    });

    if (!user) return res.status(401).json({ error: 'User not found or inactive' });

    // Loaded from the database on every request rather than trusted from the
    // token, so deactivating a user or changing their role takes effect at once
    // instead of when their token happens to expire.
    req.user = {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      username: user.username,
      email: user.email,
      roleId: user.roleId,
      roleName: user.role?.name,
      permissions: user.role?.permissions ?? [],
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function authorize(...roleNames) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (req.user.roleName === 'Admin') return next();
    if (roleNames.length > 0 && !roleNames.includes(req.user.roleName)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
}

module.exports = { authenticate, authorize };
