const express = require('express');
const { prisma } = require('../config/prisma');
const { authenticate } = require('../middleware/auth');
const { str } = require('../utils/coerce');
const { lcwToApi } = require('../utils/mappers');
const { deriveEnvironmentalGuidance, ENV_REFERENCE } = require('../services/environmentalLogic');

const router = express.Router();

router.get('/:larId', authenticate, async (req, res) => {
  try {
    const { larId } = req.params;

    const [loans, worksheets] = await Promise.all([
      prisma.loan.findMany({
        where: { larId },
        select: { id: true, loanNumber: true },
        orderBy: { displayOrder: 'asc' },
      }),
      prisma.lcwRecord.findMany({
        where: { larId },
        include: {
          borrowers: { orderBy: { displayOrder: 'asc' } },
          guarantors: { orderBy: { displayOrder: 'asc' } },
          exceptions: { orderBy: { displayOrder: 'asc' } },
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    res.json({
      lar_id: larId,
      loans: loans.map(l => ({ id: l.id, loan_number: l.loanNumber })),
      worksheets: worksheets.map(lcwToApi),
      envReference: ENV_REFERENCE,
    });
  } catch (err) {
    console.error('Get LCW error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Builds one worksheet per loan from LAR Section 1, AMP and RES.
router.post('/:larId/generate', authenticate, async (req, res) => {
  try {
    const { larId } = req.params;

    const lar = await prisma.larRequest.findUnique({
      where: { id: larId },
      include: {
        relationshipManager: { select: { firstName: true, lastName: true } },
        borrowers: { orderBy: { displayOrder: 'asc' } },
        guarantors: { orderBy: { displayOrder: 'asc' } },
        loans: {
          orderBy: { displayOrder: 'asc' },
          include: {
            collateral: { orderBy: { displayOrder: 'asc' }, take: 1 },
            exceptions: { orderBy: { displayOrder: 'asc' } },
          },
        },
        amp: { select: { nextAnnualReview: true } },
        res: { select: { totalExposureCommit: true, totalExposurePrincipal: true } },
      },
    });

    if (!lar) return res.status(404).json({ error: 'Request not found' });
    if (lar.loans.length === 0) {
      return res.status(400).json({ error: 'Add at least one loan in Section 1 before generating worksheets' });
    }

    const rmName = lar.relationshipManager
      ? `${lar.relationshipManager.firstName} ${lar.relationshipManager.lastName}`
      : null;
    const reviewFlag = lar.servesAsAnnualReview ? 'YES' : 'NO';

    const created = await prisma.$transaction(async (tx) => {
      await tx.lcwRecord.deleteMany({ where: { larId } });

      const out = [];
      for (const loan of lar.loans) {
        const primaryCollateral = loan.collateral[0];
        const record = await tx.lcwRecord.create({
          data: {
            larId,
            loanId: loan.id,
            originatingBank: lar.originatingBank,
            tceCode: lar.tceRelationshipCode,
            tceRelationshipName: lar.tceRelationshipName,
            loanNumber: loan.loanNumber,
            lobBranch: lar.lobBranch,
            totalLoanAmount: loan.totalLoanAmount,
            relationshipManager: rmName,
            relationshipReview: reviewFlag,
            servesAsAnnualReview: reviewFlag,
            proposedRiskRating: loan.proposedRiskRating,
            currentRiskRating: loan.currentRiskRating,
            sncSyndication: loan.sncSyndicationParticipation,
            nextAnnualReviewDate: lar.amp?.nextAnnualReview ?? null,
            initialInterestReserveAmount: loan.initialInterestReserveAmt,
            totalExposurePrincipal: lar.res?.totalExposurePrincipal ?? null,
            totalExposureCommit: lar.res?.totalExposureCommit ?? null,
            employeeRegO: loan.employeeOrRegO,
            bankVendor: loan.bankVendor,
            leveragedLoan: loan.leveragedLoan,
            esopLoan: loan.esopLoan,
            befdBorrower: loan.befdBorrower,
            hvcre: loan.hvcre,
            primaryCollateralType: primaryCollateral?.collateralTypePrimary ?? null,
            secondaryCollateralType: primaryCollateral?.collateralTypeSecondary ?? null,
            purposeCode: loan.purposeCode,
            productType: loan.productType,
            callReportCode: loan.callReportType,
            concentrationCode: loan.concentrationCode,
            naics: loan.naics,
            borrowers: {
              create: lar.borrowers.map((b, i) => ({
                borrowerName: b.borrowerName,
                annualRevenuePastYear: b.annualRevenuePrior,
                annualRevenue2ndYear: b.annualRevenue2yrPrior,
                displayOrder: i,
              })),
            },
            guarantors: {
              create: lar.guarantors.map((g, i) => ({
                guarantorName: g.guarantorName,
                displayOrder: i,
              })),
            },
            exceptions: {
              create: loan.exceptions.map((e, i) => ({
                exceptionName: e.exceptionName,
                exceptionAction: e.action,
                displayOrder: i,
              })),
            },
          },
          include: { borrowers: true, guarantors: true, exceptions: true },
        });
        out.push(record);
      }
      return out;
    });

    res.json({
      message: 'Worksheets generated',
      count: created.length,
      worksheets: created.map(lcwToApi),
    });
  } catch (err) {
    console.error('Generate LCW error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/worksheet/:id', authenticate, async (req, res) => {
  try {
    const d = req.body || {};

    const record = await prisma.lcwRecord.update({
      where: { id: req.params.id },
      data: {
        glType: str(d.gl_type),
        interestReserve: str(d.interest_reserve),
        accountMonitoringPlan: str(d.account_monitoring_plan),
        isSbaLoan: str(d.is_sba_loan),
        envExemptionApplies: str(d.env_exemption_applies),
        loanSize: str(d.loan_size),
        borrowerTce: str(d.borrower_tce),
        newLoanOrRenewal: str(d.new_loan_or_renewal),
        existingLoanNoNewMoney: str(d.existing_loan_no_new_money),
        securedRealEstate: str(d.secured_real_estate),
        envSensitiveNaics: str(d.env_sensitive_naics),
        fuelDispenser: str(d.fuel_dispenser),
        envConcerns: str(d.env_concerns),
      },
    });

    res.json({
      message: 'Worksheet saved',
      environmentalGuidance: deriveEnvironmentalGuidance(d),
      worksheet: lcwToApi(record),
    });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Worksheet not found' });
    console.error('Save LCW error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
