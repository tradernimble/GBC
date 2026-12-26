const { prisma } = require('../config/prisma');

// Original LAR approvals run in sequence. At the final stage DER and CRO/CCO
// are alternatives, not simultaneous approvers.
const LAR_STAGES = [
  { key: 'Submitted', label: 'Relationship Manager', approverRole: ['Relationship Manager'], next: 'Pending SCO' },
  { key: 'Pending SCO', label: 'Senior Credit Officer', approverRole: ['Senior Credit Officer'], next: 'Pending Final' },
  { key: 'Pending Final', label: 'Final Authority', approverRole: ['Director of Enterprise Risk', 'Chief Risk Officer'], next: 'Approved' },
];

// Subsequent IAFs skip RM approval.
const IAF_STAGES = [
  { key: 'Submitted', label: 'Senior Credit Officer', approverRole: ['Senior Credit Officer'], next: 'Pending Final' },
  { key: 'Pending Final', label: 'Final Authority', approverRole: ['Director of Enterprise Risk', 'Chief Risk Officer'], next: 'Approved' },
];

const getStages = (type = 'lar') => (type === 'iaf' ? IAF_STAGES : LAR_STAGES);

const getStage = (status, type = 'lar') => getStages(type).find(s => s.key === status);

function canApprove(user, status, type = 'lar') {
  if (!user) return false;
  if (user.roleName === 'Admin') return true;
  const stage = getStage(status, type);
  return Boolean(stage && stage.approverRole.includes(user.roleName));
}

async function logAction(tx, { larId, iafId, action, fromStatus, toStatus, approverId, approverRole, comments }) {
  await tx.approvalLog.create({
    data: {
      larId, iafId: iafId || null, action,
      fromStatus, toStatus, approverId, approverRole,
      comments: comments || null,
    },
  });
}

async function notifyUsers(tx, userIds, { larId, title, message, type }) {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return;
  await tx.notification.createMany({
    data: unique.map(userId => ({ userId, larId: larId || null, title, message, type })),
  });
}

// Everyone active in one of the named roles — used to alert the next stage.
async function usersInRoles(tx, roleNames) {
  const roles = Array.isArray(roleNames) ? roleNames : [roleNames];
  const users = await tx.user.findMany({
    where: { isActive: true, role: { name: { in: roles } } },
    select: { id: true },
  });
  return users.map(u => u.id);
}

module.exports = {
  getStages, getStage, canApprove, logAction, notifyUsers, usersInRoles,
  LAR_STAGES, IAF_STAGES,
};
