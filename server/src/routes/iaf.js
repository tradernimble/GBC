const express = require('express');
const { prisma } = require('../config/prisma');
const { authenticate } = require('../middleware/auth');
const { date, str } = require('../utils/coerce');
const { iafToApi, iafItemToApi } = require('../utils/mappers');

const router = express.Router();

const DEFAULT_TERMS = [
  'Borrower', 'Loan or FAC#', 'Commitment', 'Equity', 'Pricing', 'Fee',
  'Repayment', 'Maturity', 'LTV', 'LTC', 'Collateral', 'Interest Reserve',
  'Guarantee', 'Policy Exception', 'Lot Release', 'Other',
];

const day = (v) => (v ? new Date(v).toISOString().slice(0, 10) : null);

router.get('/:larId', authenticate, async (req, res) => {
  try {
    const { larId } = req.params;

    const lar = await prisma.larRequest.findUnique({
      where: { id: larId },
      include: {
        relationshipManager: { select: { firstName: true, lastName: true } },
        borrowers: { orderBy: { displayOrder: 'asc' } },
        loans: { orderBy: { displayOrder: 'asc' } },
        iafs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: { summaryItems: { orderBy: { displayOrder: 'asc' } } },
        },
      },
    });

    if (!lar) return res.status(404).json({ error: 'Request not found' });

    // Values the IAF auto-populates from LAR Section 1.
    const source = {
      lob_branch: lar.lobBranch,
      current_risk_rating: lar.currentRiskRating,
      proposed_risk_rating: lar.proposedRiskRating,
      rm: lar.relationshipManager
        ? `${lar.relationshipManager.firstName} ${lar.relationshipManager.lastName}`
        : null,
      original_lar_date: day(lar.submittedAt),
      original_lar_approval_date: day(lar.approvedAt),
      sponsor: lar.sponsor,
      multipleBorrowers: lar.borrowers.length > 1,
      borrowers: lar.borrowers.map(b => b.borrowerName),
      loans: lar.loans.map(l => ({
        id: l.id,
        loan_number: l.loanNumber,
        loan_fees: l.loanFees === null ? null : Number(l.loanFees),
        term_maturity: l.termMaturity,
        combined_ltv: l.combinedLtv === null ? null : Number(l.combinedLtv),
        combined_ltc: l.combinedLtc === null ? null : Number(l.combinedLtc),
        interest_reserve: l.interestReserve,
      })),
    };

    const iaf = lar.iafs[0];
    if (!iaf) {
      return res.json({
        lar_id: larId,
        exists: false,
        source,
        summaryItems: DEFAULT_TERMS.map((t, i) => ({
          term_name: t, as_originally_approved: '', proposed: '', display_order: i,
        })),
      });
    }

    res.json({
      ...iafToApi(iaf),
      exists: true,
      source,
      summaryItems: iaf.summaryItems.map(iafItemToApi),
    });
  } catch (err) {
    console.error('Get IAF error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/:larId', authenticate, async (req, res) => {
  try {
    const { larId } = req.params;
    const d = req.body || {};

    const lar = await prisma.larRequest.findUnique({ where: { id: larId }, select: { id: true } });
    if (!lar) return res.status(404).json({ error: 'Request not found' });

    const fields = {
      sponsor: str(d.sponsor),
      address: str(d.address),
      lobBranch: str(d.lob_branch),
      iafDate: date(d.iaf_date),
      currentRiskRating: str(d.current_risk_rating),
      proposedRiskRating: str(d.proposed_risk_rating),
      rm: str(d.rm),
      originalLarDate: date(d.original_lar_date),
      originalLarApprovalDate: date(d.original_lar_approval_date),
      befdBorrower: str(d.befd_borrower),
      justification: str(d.justification),
      approvalRm: str(d.approval_rm),
      approver: str(d.approver),
      approverDate: date(d.approver_date),
    };

    const items = Array.isArray(d.summaryItems) ? d.summaryItems : [];

    const iaf = await prisma.$transaction(async (tx) => {
      const existing = await tx.iafRecord.findFirst({
        where: { larId },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });

      const record = existing
        ? await tx.iafRecord.update({ where: { id: existing.id }, data: fields })
        : await tx.iafRecord.create({ data: { larId, createdById: req.user.id, ...fields } });

      await tx.iafSummaryItem.deleteMany({ where: { iafId: record.id } });
      if (items.length > 0) {
        await tx.iafSummaryItem.createMany({
          data: items.map((it, i) => ({
            iafId: record.id,
            termName: it.term_name,
            asOriginallyApproved: str(it.as_originally_approved),
            proposed: str(it.proposed),
            displayOrder: i,
          })),
        });
      }

      return record;
    });

    res.json({ id: iaf.id, message: 'IAF saved' });
  } catch (err) {
    console.error('Save IAF error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
