const express = require('express');
const multer = require('multer');
const { parseExposureFile, buildTemplate } = require('../services/resImport');
const { prisma } = require('../config/prisma');
const { authenticate } = require('../middleware/auth');
const { num, money, date, str } = require('../utils/coerce');
const {
  resLoanExposureToApi, resBorrowerExposureToApi, resDepositToApi,
} = require('../utils/mappers');

const router = express.Router();

// The workbook is read and discarded; nothing is written to disk.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

router.get('/template', authenticate, async (req, res) => {
  res.attachment('res-exposure-template.xlsx');
  res.send(Buffer.from(await buildTemplate()));
});

// Reads exposure rows from an uploaded workbook. Nothing is saved until the
// user reviews the grid and presses Save.
router.post('/:larId/import', authenticate, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file was uploaded' });
  try {
    res.json({ loanExposure: await parseExposureFile(req.file.buffer, req.file.originalname) });
  } catch (err) {
    res.status(400).json({ error: err.expose ? err.message : 'That file could not be read. Upload an .xlsx or .csv file.' });
  }
});

router.get('/:larId', authenticate, async (req, res) => {
  try {
    const { larId } = req.params;
    const record = await prisma.resRecord.findUnique({
      where: { larId },
      include: {
        loanExposure: { orderBy: { displayOrder: 'asc' } },
        borrowerExposure: { orderBy: { displayOrder: 'asc' } },
        depositAccounts: { orderBy: { displayOrder: 'asc' } },
      },
    });

    if (!record) {
      return res.json({
        lar_id: larId, exists: false,
        loanExposure: [], borrowerExposure: [],
        interestBearing: [], nonInterestBearing: [],
        total_exposure_gbc_commit: 0,
        total_exposure_gbc_principal: 0,
      });
    }

    res.json({
      id: record.id,
      lar_id: record.larId,
      exists: true,
      total_exposure_gbc_commit: Number(record.totalExposureCommit),
      total_exposure_gbc_principal: Number(record.totalExposurePrincipal),
      loanExposure: record.loanExposure.map(resLoanExposureToApi),
      borrowerExposure: record.borrowerExposure.map(resBorrowerExposureToApi),
      interestBearing: record.depositAccounts
        .filter(d => d.accountType === 'interest_bearing').map(resDepositToApi),
      nonInterestBearing: record.depositAccounts
        .filter(d => d.accountType === 'non_interest_bearing').map(resDepositToApi),
    });
  } catch (err) {
    console.error('Get RES error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Seeds the exposure grid from LAR Section 1: relationship, TCE code and
// officer are relationship-level; rate and loan amount match by loan number.
router.post('/:larId/populate', authenticate, async (req, res) => {
  try {
    const lar = await prisma.larRequest.findUnique({
      where: { id: req.params.larId },
      include: {
        relationshipManager: { select: { firstName: true, lastName: true } },
        borrowers: { orderBy: { displayOrder: 'asc' } },
        loans: { orderBy: { displayOrder: 'asc' } },
      },
    });

    if (!lar) return res.status(404).json({ error: 'Request not found' });

    const officer = lar.relationshipManager
      ? `${lar.relationshipManager.firstName} ${lar.relationshipManager.lastName}`
      : '';

    // One row per borrower or per loan, whichever there are more of. A request
    // can have loans before any borrower is named, and each loan is still an
    // exposure, so the table must not come out empty just because the
    // borrower list is.
    const rowCount = Math.max(lar.borrowers.length, lar.loans.length);

    const loanExposure = Array.from({ length: rowCount }, (_, i) => {
      const borrowerIndex = lar.borrowers[i] ? i : 0;
      const b = lar.borrowers[borrowerIndex];
      const loan = (b && lar.loans.find(l => l.loanNumber && l.loanNumber === b.loanNumber))
        || lar.loans[i] || lar.loans[0];
      return {
        borrower_number: b ? String(borrowerIndex + 1) : '',
        relationship: lar.relationshipStatus || '',
        tce_code: lar.tceRelationshipCode || '',
        borrower_name: b?.borrowerName || '',
        loan_number: loan?.loanNumber || '',
        officer,
        origin_date: null,
        maturity_date: null,
        product: loan?.productType || '',
        proposed_risk_rating: loan?.proposedRiskRating || lar.proposedRiskRating || '',
        interest_rate: loan?.interestRate ? Number(loan.interestRate) : null,
        gbc_loan_amount: loan ? Number(loan.netLoanAmount) : 0,
        gbc_commit: 0,
        gbc_principal: 0,
        gbc_available: 0,
        set_tce_code: '',
        set_tce_relation: '',
      };
    });

    res.json({ loanExposure });
  } catch (err) {
    console.error('Populate RES error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/:larId', authenticate, async (req, res) => {
  try {
    const { larId } = req.params;
    const d = req.body || {};

    const lar = await prisma.larRequest.findUnique({ where: { id: larId }, select: { id: true } });
    if (!lar) return res.status(404).json({ error: 'Request not found' });

    const loanExposure = Array.isArray(d.loanExposure) ? d.loanExposure : [];
    const borrowerExposure = Array.isArray(d.borrowerExposure) ? d.borrowerExposure : [];
    const interestBearing = Array.isArray(d.interestBearing) ? d.interestBearing : [];
    const nonInterestBearing = Array.isArray(d.nonInterestBearing) ? d.nonInterestBearing : [];

    const totalCommit = loanExposure.reduce((s, r) => s + money(r.gbc_commit), 0);
    const totalPrincipal = loanExposure.reduce((s, r) => s + money(r.gbc_principal), 0);

    const record = await prisma.$transaction(async (tx) => {
      const res_ = await tx.resRecord.upsert({
        where: { larId },
        update: { totalExposureCommit: totalCommit, totalExposurePrincipal: totalPrincipal },
        create: { larId, totalExposureCommit: totalCommit, totalExposurePrincipal: totalPrincipal },
      });

      await tx.resLoanExposure.deleteMany({ where: { resId: res_.id } });
      await tx.resBorrowerExposure.deleteMany({ where: { resId: res_.id } });
      await tx.resDepositAccount.deleteMany({ where: { resId: res_.id } });

      if (loanExposure.length > 0) {
        await tx.resLoanExposure.createMany({
          data: loanExposure.map((r, i) => ({
            resId: res_.id,
            borrowerNumber: str(r.borrower_number),
            relationship: str(r.relationship),
            tceCode: str(r.tce_code),
            borrowerName: str(r.borrower_name),
            loanNumber: str(r.loan_number),
            officer: str(r.officer),
            originDate: date(r.origin_date),
            maturityDate: date(r.maturity_date),
            product: str(r.product),
            proposedRiskRating: str(r.proposed_risk_rating),
            interestRate: num(r.interest_rate),
            loanAmount: money(r.gbc_loan_amount),
            commit: money(r.gbc_commit),
            principal: money(r.gbc_principal),
            available: money(r.gbc_available),
            setTceCode: str(r.set_tce_code),
            setTceRelation: str(r.set_tce_relation),
            displayOrder: i,
          })),
        });
      }

      if (borrowerExposure.length > 0) {
        await tx.resBorrowerExposure.createMany({
          data: borrowerExposure.map((b, i) => ({
            resId: res_.id,
            borrowerNumber: str(b.borrower_number),
            borrowerName: str(b.borrower_name),
            exposure: money(b.exposure),
            displayOrder: i,
          })),
        });
      }

      const deposits = [
        ...interestBearing.map((a, i) => ({ accountType: 'interest_bearing', a, i })),
        ...nonInterestBearing.map((a, i) => ({ accountType: 'non_interest_bearing', a, i })),
      ];
      if (deposits.length > 0) {
        await tx.resDepositAccount.createMany({
          data: deposits.map(({ accountType, a, i }) => ({
            resId: res_.id,
            accountType,
            borrowerNumber: str(a.borrower_number),
            accountNumber: str(a.account_number),
            accountCategory: str(a.account_category),
            avgBalance: money(a.avg_balance),
            displayOrder: i,
          })),
        });
      }

      return res_;
    });

    res.json({ id: record.id, message: 'RES saved' });
  } catch (err) {
    console.error('Save RES error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
