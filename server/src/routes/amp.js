const express = require('express');
const { prisma } = require('../config/prisma');
const { authenticate } = require('../middleware/auth');
const { date, str } = require('../utils/coerce');
const { ampToApi, ampReportingToApi, ampCovenantToApi } = require('../utils/mappers');

const router = express.Router();

router.get('/:larId', authenticate, async (req, res) => {
  try {
    const { larId } = req.params;

    const [amp, borrowers, guarantors] = await Promise.all([
      prisma.ampRecord.findUnique({
        where: { larId },
        include: {
          financialReporting: { orderBy: { displayOrder: 'asc' } },
          covenants: { orderBy: { displayOrder: 'asc' } },
        },
      }),
      prisma.borrower.findMany({
        where: { larId },
        select: { borrowerName: true },
        orderBy: { displayOrder: 'asc' },
      }),
      prisma.guarantor.findMany({
        where: { larId },
        select: { guarantorName: true },
        orderBy: { displayOrder: 'asc' },
      }),
    ]);

    const lists = {
      borrowerList: borrowers.map(b => ({ borrower_name: b.borrowerName })),
      guarantorList: guarantors.map(g => ({ guarantor_name: g.guarantorName })),
    };

    if (!amp) {
      return res.json({
        lar_id: larId, exists: false,
        financialReporting: [], covenants: [], ...lists,
      });
    }

    res.json({
      ...ampToApi(amp),
      exists: true,
      financialReporting: amp.financialReporting.map(ampReportingToApi),
      covenants: amp.covenants.map(ampCovenantToApi),
      ...lists,
    });
  } catch (err) {
    console.error('Get AMP error:', err);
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
      lastAnnualReview: date(d.last_annual_review),
      nextAnnualReview: date(d.next_annual_review),
      achApprovalDate: date(d.ach_approval_date),
      achMaturityDate: date(d.ach_maturity_date),
      facility1: str(d.facility_1),
      facility2: str(d.facility_2),
      facility3: str(d.facility_3),
      facility4: str(d.facility_4),
      facility1Secondary: str(d.facility_1_secondary),
      facility2Secondary: str(d.facility_2_secondary),
      facility3Secondary: str(d.facility_3_secondary),
      facility4Secondary: str(d.facility_4_secondary),
      facility1Tertiary: str(d.facility_1_tertiary),
      facility2Tertiary: str(d.facility_2_tertiary),
      facility3Tertiary: str(d.facility_3_tertiary),
      facility4Tertiary: str(d.facility_4_tertiary),
      guarantors: str(d.guarantors),
      closingRequirements: str(d.closing_requirements),
      entityType: str(d.entity_type),
      entityTypeSecondary: str(d.entity_type_secondary),
      fiscalYearEnd: str(d.fiscal_year_end),
      ampComment: str(d.amp_comment),
      ampRm: str(d.amp_rm),
      ampDate: date(d.amp_date),
    };

    const reporting = Array.isArray(d.financialReporting) ? d.financialReporting : [];
    const covenants = Array.isArray(d.covenants) ? d.covenants : [];

    const amp = await prisma.$transaction(async (tx) => {
      const record = await tx.ampRecord.upsert({
        where: { larId },
        update: fields,
        create: { larId, ...fields },
      });

      await tx.ampFinancialReporting.deleteMany({ where: { ampId: record.id } });
      await tx.ampCovenant.deleteMany({ where: { ampId: record.id } });

      if (reporting.length > 0) {
        await tx.ampFinancialReporting.createMany({
          data: reporting.map((r, i) => ({
            ampId: record.id,
            financial: str(r.financial),
            forField: str(r.for_field),
            quality: str(r.quality),
            frequency: str(r.frequency),
            days: str(r.days),
            periodEnd: str(r.period_end),
            lastInFile: date(r.last_in_file),
            nextOweDate: date(r.next_owe_date),
            nextDueDate: date(r.next_due_date),
            additionalComment: str(r.additional_comment),
            displayOrder: i,
          })),
        });
      }

      if (covenants.length > 0) {
        await tx.ampCovenant.createMany({
          data: covenants.map((c, i) => ({
            ampId: record.id,
            type: str(c.type),
            ratio: str(c.ratio),
            defined: str(c.defined),
            whenMeasured: str(c.when_measured),
            displayOrder: i,
          })),
        });
      }

      return record;
    });

    res.json({ id: amp.id, message: 'AMP saved' });
  } catch (err) {
    console.error('Save AMP error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
