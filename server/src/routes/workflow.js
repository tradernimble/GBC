const express = require('express');
const { prisma } = require('../config/prisma');
const { authenticate } = require('../middleware/auth');
const {
  getStages, getStage, canApprove, logAction, notifyUsers, usersInRoles,
} = require('../services/workflow');
const { approvalLogToApi, notificationToApi } = require('../utils/mappers');

const router = express.Router();

router.get('/stages', authenticate, (req, res) => {
  res.json({ lar: getStages('lar'), iaf: getStages('iaf') });
});

router.get('/notifications', authenticate, async (req, res) => {
  try {
    const rows = await prisma.notification.findMany({
      where: { userId: req.user.id },
      include: { lar: { select: { refNo: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json(rows.map(notificationToApi));
  } catch (err) {
    console.error('Get notifications error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/notifications/:id/read', authenticate, async (req, res) => {
  try {
    await prisma.notification.updateMany({
      where: { id: req.params.id, userId: req.user.id },
      data: { isRead: true },
    });
    res.json({ message: 'Marked as read' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:larId/history', authenticate, async (req, res) => {
  try {
    const rows = await prisma.approvalLog.findMany({
      where: { larId: req.params.larId },
      include: { approver: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(rows.map(approvalLogToApi));
  } catch (err) {
    console.error('Get history error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:larId/submit', authenticate, async (req, res) => {
  try {
    const { larId } = req.params;
    const { comments } = req.body || {};

    const lar = await prisma.larRequest.findUnique({ where: { id: larId } });
    if (!lar) return res.status(404).json({ error: 'Request not found' });
    if (lar.status !== 'Draft' && lar.status !== 'Returned') {
      return res.status(409).json({ error: `A request with status "${lar.status}" cannot be submitted` });
    }

    const loanCount = await prisma.loan.count({ where: { larId } });
    if (loanCount === 0) {
      return res.status(400).json({ error: 'Add at least one loan before submitting' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.larRequest.update({
        where: { id: larId },
        data: {
          status: 'Submitted',
          submittedAt: lar.submittedAt ?? new Date(),
          updatedById: req.user.id,
        },
      });

      await logAction(tx, {
        larId, action: 'Submit', fromStatus: lar.status, toStatus: 'Submitted',
        approverId: req.user.id, approverRole: req.user.roleName, comments,
      });

      const recipients = await usersInRoles(tx, getStage('Submitted').approverRole);
      await notifyUsers(tx, recipients, {
        larId,
        title: `${lar.refNo} submitted for approval`,
        message: `${req.user.firstName} ${req.user.lastName} submitted ${lar.refNo} for your approval.`,
        type: 'approval_request',
      });
    });

    res.json({ message: 'Submitted for approval', status: 'Submitted' });
  } catch (err) {
    console.error('Submit error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:larId/approve', authenticate, async (req, res) => {
  try {
    const { larId } = req.params;
    const { comments } = req.body || {};

    const lar = await prisma.larRequest.findUnique({ where: { id: larId } });
    if (!lar) return res.status(404).json({ error: 'Request not found' });

    const stage = getStage(lar.status);
    if (!stage) {
      return res.status(409).json({ error: `A request with status "${lar.status}" is not awaiting approval` });
    }
    if (!canApprove(req.user, lar.status)) {
      return res.status(403).json({ error: 'Your role cannot approve at this stage' });
    }

    const nextStatus = stage.next;
    const isFinal = nextStatus === 'Approved';

    await prisma.$transaction(async (tx) => {
      await tx.larRequest.update({
        where: { id: larId },
        data: {
          status: nextStatus,
          approvedAt: isFinal ? new Date() : null,
          updatedById: req.user.id,
        },
      });

      // Record the approval against this approver's signature line.
      await tx.approvalSignature.updateMany({
        where: { larId, roleTitle: { contains: req.user.roleName, mode: 'insensitive' } },
        data: {
          status: 'Approved',
          userId: req.user.id,
          signatureDate: new Date(),
          comments: comments || null,
        },
      });

      await logAction(tx, {
        larId, action: 'Approve', fromStatus: lar.status, toStatus: nextStatus,
        approverId: req.user.id, approverRole: req.user.roleName, comments,
      });

      if (isFinal) {
        await notifyUsers(tx, [lar.createdById, lar.relationshipManagerId], {
          larId,
          title: `${lar.refNo} fully approved`,
          message: `${lar.refNo} has received final approval.`,
          type: 'final_approval',
        });
      } else {
        const recipients = await usersInRoles(tx, getStage(nextStatus).approverRole);
        await notifyUsers(tx, recipients, {
          larId,
          title: `${lar.refNo} awaiting your approval`,
          message: `${lar.refNo} has advanced to ${getStage(nextStatus).label}.`,
          type: 'approval_request',
        });
      }
    });

    res.json({ message: 'Approved', status: nextStatus });
  } catch (err) {
    console.error('Approve error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// An approver may send a request back to the underwriter or any earlier stage.
router.post('/:larId/return', authenticate, async (req, res) => {
  try {
    const { larId } = req.params;
    const { comments, returnToStatus } = req.body || {};

    if (!comments || !String(comments).trim()) {
      return res.status(400).json({ error: 'Comments are required when returning a request' });
    }

    const lar = await prisma.larRequest.findUnique({ where: { id: larId } });
    if (!lar) return res.status(404).json({ error: 'Request not found' });
    if (!canApprove(req.user, lar.status)) {
      return res.status(403).json({ error: 'Your role cannot return this request at this stage' });
    }

    const allowedTargets = ['Returned', 'Submitted', 'Pending SCO'];
    const target = allowedTargets.includes(returnToStatus) ? returnToStatus : 'Returned';

    await prisma.$transaction(async (tx) => {
      await tx.larRequest.update({
        where: { id: larId },
        data: { status: target, approvedAt: null, updatedById: req.user.id },
      });

      await tx.approvalSignature.updateMany({
        where: { larId, roleTitle: { contains: req.user.roleName, mode: 'insensitive' } },
        data: { status: 'Returned', comments },
      });

      await logAction(tx, {
        larId, action: 'Return', fromStatus: lar.status, toStatus: target,
        approverId: req.user.id, approverRole: req.user.roleName, comments,
      });

      await notifyUsers(tx, [lar.createdById, lar.preparedById], {
        larId,
        title: `${lar.refNo} returned for changes`,
        message: `${req.user.firstName} ${req.user.lastName} returned ${lar.refNo}: ${comments}`,
        type: 'returned',
      });
    });

    res.json({ message: 'Returned for changes', status: target });
  } catch (err) {
    console.error('Return error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
