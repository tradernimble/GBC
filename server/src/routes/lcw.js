const express = require('express');
const { prisma } = require('../config/prisma');
const { authenticate } = require('../middleware/auth');
const { str, date } = require('../utils/coerce');
const { syncWorksheets } = require('../services/lcwSync');
const { lcwToApi } = require('../utils/mappers');
const { deriveEnvironmentalGuidance, ENV_REFERENCE } = require('../services/environmentalLogic');

const router = express.Router();

// Guidance for the answers currently on screen, saved or not.
router.post('/guidance', authenticate, (req, res) => {
  res.json(deriveEnvironmentalGuidance(req.body || {}));
});

// Worksheets follow LAR Section 1: opening this page brings them up to date.
router.get('/:larId', authenticate, async (req, res) => {
  try {
    const { larId } = req.params;
    const worksheets = await syncWorksheets(larId);
    if (!worksheets) return res.status(404).json({ error: 'Request not found' });

    res.json({
      lar_id: larId,
      worksheets: worksheets.map(w => ({
        ...lcwToApi(w),
        environmental_guidance: deriveEnvironmentalGuidance(lcwToApi(w)),
      })),
      envReference: ENV_REFERENCE,
    });
  } catch (err) {
    console.error('Get LCW error:', err);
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
        relationshipReviewDate: date(d.relationship_review_date),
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
