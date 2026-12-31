const express = require('express');
const { prisma } = require('../config/prisma');
const { authenticate } = require('../middleware/auth');
const { generateRefNo } = require('../utils/refGenerator');
const { num, money, date, str, optionalBool } = require('../utils/coerce');
const {
  larToApi, borrowerToApi, guarantorToApi, loanToApi,
  signatureToApi, attachmentToApi,
} = require('../utils/mappers');

const router = express.Router();

const SIGNATURE_ROLES = [
  'Underwriter',
  'Relationship Manager',
  'Line Of Business Leader',
  'Senior Credit Officer',
  'Director of Enterprise Risk',
  'Chief Risk/Credit Officer',
  'Other Approval Authority',
];

// Fields that count as "the user has entered something". Anything the form can
// set belongs here; status and the audit columns do not, because they are set
// by the server rather than typed.
const CREATE_FIELDS = [
  'relationship_status', 'originating_bank', 'relationship_manager_id', 'lob_branch',
  'prepared_by', 'sponsor', 'business_type_occupation', 'tce_relationship_name',
  'tce_relationship_code', 'total_credit_exposure_current', 'total_credit_exposure_proposed',
  'ach_exposure_current', 'ach_exposure_proposed', 'approved_ach_relationship_name',
  'serves_as_annual_review', 'parent_cis_number', 'parent_name', 'master_guidance_line',
  'current_risk_rating', 'proposed_risk_rating', 'additional_comments',
  'environmental_concerns', 'conditions_to_close',
];

// The repeating tables below Loan Details. A borrower, guarantor or loan is
// just as much "something entered" as a field at the top of the form, so the
// client sends the rows it is about to save and any surviving row counts.
const CHILD_LISTS = ['borrowers', 'guarantors', 'loans'];

/**
 * True when the form carries anything the user could have typed, anywhere on
 * the page. An empty string and null are "not filled": those are what an
 * untouched form sends. A false is filled, because answering "No" is an answer.
 */
function hasAnyValue(d = {}) {
  const fieldFilled = CREATE_FIELDS.some((key) => {
    const v = d[key];
    if (v === undefined || v === null) return false;
    if (typeof v === 'string') return v.trim() !== '';
    return true;
  });
  if (fieldFilled) return true;

  return CHILD_LISTS.some((key) => Array.isArray(d[key]) && d[key].length > 0);
}

// The form is the author's to change only while the request is a draft.
// Submitting hands it to the approvers and closes it; returning it for changes
// puts it back to 'Returned', which opens it again.
const EDITABLE_STATUSES = ['Draft', 'Returned'];

/**
 * Checks a request may still be edited. Returns null when it may, or the
 * { code, body } to reply with when it may not. Approval signatures are not
 * covered: approvers sign after the request has been submitted.
 */
async function editBlocked(larId) {
  const existing = await prisma.larRequest.findUnique({
    where: { id: larId },
    select: { status: true },
  });
  if (!existing) return { code: 404, body: { error: 'Request not found' } };
  if (!EDITABLE_STATUSES.includes(existing.status)) {
    return {
      code: 409,
      body: { error: `A request that has been ${existing.status.toLowerCase()} can no longer be edited` },
    };
  }
  return null;
}

router.get('/', authenticate, async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const { status, search } = req.query;

    const where = {
      isActive: true,
      ...(status ? { status: String(status) } : {}),
      ...(search
        ? {
            OR: [
              { refNo: { contains: String(search), mode: 'insensitive' } },
              { preparedBy: { contains: String(search), mode: 'insensitive' } },
              { originatingBank: { contains: String(search), mode: 'insensitive' } },
              { sponsor: { contains: String(search), mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, rows] = await prisma.$transaction([
      prisma.larRequest.count({ where }),
      prisma.larRequest.findMany({
        where,
        include: { relationshipManager: { select: { firstName: true, lastName: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({
      data: rows.map(r => ({
        id: r.id,
        ref_no: r.refNo,
        relationship_status: r.relationshipStatus,
        prepared_by: r.preparedBy,
        sponsor: r.sponsor,
        originating_bank: r.originatingBank,
        lob_branch: r.lobBranch,
        status: r.status,
        created_at: r.createdAt,
        updated_at: r.updatedAt,
        relationship_manager: r.relationshipManager
          ? `${r.relationshipManager.firstName} ${r.relationshipManager.lastName}`
          : null,
      })),
      total,
      page,
      limit,
    });
  } catch (err) {
    console.error('List LAR error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:id', authenticate, async (req, res) => {
  try {
    const lar = await prisma.larRequest.findUnique({
      where: { id: req.params.id },
      include: {
        relationshipManager: { select: { firstName: true, lastName: true } },
        borrowers: { orderBy: { displayOrder: 'asc' } },
        guarantors: { orderBy: { displayOrder: 'asc' } },
        loans: {
          orderBy: { displayOrder: 'asc' },
          include: {
            collateral: { orderBy: { displayOrder: 'asc' } },
            exceptions: { orderBy: { displayOrder: 'asc' } },
          },
        },
        exceptions: { orderBy: { displayOrder: 'asc' } },
        signatures: { orderBy: { displayOrder: 'asc' } },
        attachments: {
          orderBy: { createdAt: 'desc' },
          include: { uploadedBy: { select: { firstName: true, lastName: true } } },
        },
      },
    });

    if (!lar) return res.status(404).json({ error: 'Request not found' });

    res.json({
      ...larToApi(lar),
      borrowers: lar.borrowers.map(borrowerToApi),
      guarantors: lar.guarantors.map(guarantorToApi),
      loans: lar.loans.map(loanToApi),
      signatures: lar.signatures.map(signatureToApi),
      attachments: lar.attachments.map(attachmentToApi),
    });
  } catch (err) {
    if (err.code === 'P2023') return res.status(400).json({ error: 'Invalid request id' });
    console.error('Get LAR error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/', authenticate, async (req, res) => {
  try {
    const d = req.body || {};

    // A reference number is only issued once there is something to file it
    // under. Any one field is enough; only a completely empty form is refused,
    // so a number is never spent on a page that was opened and abandoned.
    if (!hasAnyValue(d)) {
      return res.status(400).json({ error: 'Fill in at least one field before saving.' });
    }

    const lar = await prisma.$transaction(async (tx) => {
      const refNo = await generateRefNo(tx);
      return tx.larRequest.create({
        data: {
          refNo,
          relationshipStatus: str(d.relationship_status),
          originatingBank: str(d.originating_bank),
          relationshipManagerId: str(d.relationship_manager_id),
          lobBranch: str(d.lob_branch),
          preparedBy: str(d.prepared_by),
          preparedById: req.user.id,
          sponsor: str(d.sponsor),
          businessTypeOccupation: str(d.business_type_occupation),
          tceRelationshipName: str(d.tce_relationship_name),
          tceRelationshipCode: str(d.tce_relationship_code),
          totalCreditExposureCurrent: money(d.total_credit_exposure_current),
          totalCreditExposureProposed: money(d.total_credit_exposure_proposed),
          achExposureCurrent: money(d.ach_exposure_current),
          achExposureProposed: money(d.ach_exposure_proposed),
          approvedAchRelationshipName: str(d.approved_ach_relationship_name),
          servesAsAnnualReview: optionalBool(d.serves_as_annual_review),
          parentCisNumber: str(d.parent_cis_number),
          parentName: str(d.parent_name),
          masterGuidanceLine: str(d.master_guidance_line),
          currentRiskRating: str(d.current_risk_rating),
          proposedRiskRating: str(d.proposed_risk_rating),
          additionalComments: str(d.additional_comments),
          environmentalConcerns: str(d.environmental_concerns),
          conditionsToClose: str(d.conditions_to_close),
          status: 'Draft',
          createdById: req.user.id,
          updatedById: req.user.id,
          signatures: {
            create: SIGNATURE_ROLES.map((roleTitle, i) => ({ roleTitle, displayOrder: i })),
          },
        },
        // Returned with the record so the caller does not have to read it back
        // just to show the signature rows it has only now brought into being.
        include: { signatures: { orderBy: { displayOrder: 'asc' } } },
      });
    });

    res.status(201).json({
      ...larToApi(lar),
      signatures: lar.signatures.map(signatureToApi),
    });
  } catch (err) {
    console.error('Create LAR error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/:id', authenticate, async (req, res) => {
  try {
    const d = req.body || {};
    const blocked = await editBlocked(req.params.id);
    if (blocked) return res.status(blocked.code).json(blocked.body);

    const lar = await prisma.larRequest.update({
      where: { id: req.params.id },
      data: {
        relationshipStatus: str(d.relationship_status),
        originatingBank: str(d.originating_bank),
        relationshipManagerId: str(d.relationship_manager_id),
        lobBranch: str(d.lob_branch),
        preparedBy: str(d.prepared_by),
        sponsor: str(d.sponsor),
        businessTypeOccupation: str(d.business_type_occupation),
        tceRelationshipName: str(d.tce_relationship_name),
        tceRelationshipCode: str(d.tce_relationship_code),
        totalCreditExposureCurrent: money(d.total_credit_exposure_current),
        totalCreditExposureProposed: money(d.total_credit_exposure_proposed),
        achExposureCurrent: money(d.ach_exposure_current),
        achExposureProposed: money(d.ach_exposure_proposed),
        approvedAchRelationshipName: str(d.approved_ach_relationship_name),
        servesAsAnnualReview: optionalBool(d.serves_as_annual_review),
        parentCisNumber: str(d.parent_cis_number),
        parentName: str(d.parent_name),
        masterGuidanceLine: str(d.master_guidance_line),
        currentRiskRating: str(d.current_risk_rating),
        proposedRiskRating: str(d.proposed_risk_rating),
        additionalComments: str(d.additional_comments),
        environmentalConcerns: str(d.environmental_concerns),
        conditionsToClose: str(d.conditions_to_close),
        updatedById: req.user.id,
      },
      include: { relationshipManager: { select: { firstName: true, lastName: true } } },
    });

    res.json(larToApi(lar));
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Request not found' });
    console.error('Update LAR error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/:id/borrowers', authenticate, async (req, res) => {
  try {
    const list = Array.isArray(req.body.borrowers) ? req.body.borrowers : [];
    const larId = req.params.id;

    const blocked = await editBlocked(larId);
    if (blocked) return res.status(blocked.code).json(blocked.body);

    const rows = await prisma.$transaction(async (tx) => {
      await tx.borrower.deleteMany({ where: { larId } });
      if (list.length === 0) return [];
      await tx.borrower.createMany({
        data: list.map((b, i) => ({
          larId,
          borrowerName: b.borrower_name,
          annualRevenuePrior: num(b.annual_revenue_prior),
          annualRevenue2yrPrior: num(b.annual_revenue_2yr_prior),
          typeOfEntity: str(b.type_of_entity),
          ofacAlert: str(b.ofac_alert),
          consolidatedFs: str(b.consolidated_fs),
          loanNumber: str(b.loan_number),
          displayOrder: i,
        })),
      });
      return tx.borrower.findMany({ where: { larId }, orderBy: { displayOrder: 'asc' } });
    });

    res.json(rows.map(borrowerToApi));
  } catch (err) {
    console.error('Save borrowers error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/:id/guarantors', authenticate, async (req, res) => {
  try {
    const list = Array.isArray(req.body.guarantors) ? req.body.guarantors : [];
    const larId = req.params.id;

    const blocked = await editBlocked(larId);
    if (blocked) return res.status(blocked.code).json(blocked.body);

    const rows = await prisma.$transaction(async (tx) => {
      await tx.guarantor.deleteMany({ where: { larId } });
      if (list.length === 0) return [];
      await tx.guarantor.createMany({
        data: list.map((g, i) => ({
          larId,
          guarantorName: g.guarantor_name,
          guaranteeType: str(g.guarantee_type),
          ofacAlert: str(g.ofac_alert),
          displayOrder: i,
        })),
      });
      return tx.guarantor.findMany({ where: { larId }, orderBy: { displayOrder: 'asc' } });
    });

    res.json(rows.map(guarantorToApi));
  } catch (err) {
    console.error('Save guarantors error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Replaces the whole loan set, including nested collateral and exceptions.
router.put('/:id/loans', authenticate, async (req, res) => {
  try {
    const list = Array.isArray(req.body.loans) ? req.body.loans : [];
    const larId = req.params.id;

    const blocked = await editBlocked(larId);
    if (blocked) return res.status(blocked.code).json(blocked.body);

    const rows = await prisma.$transaction(async (tx) => {
      // Loans keep their id across saves so each one stays linked to its
      // Loan Code Worksheet. Collateral and exceptions are replaced wholesale.
      const existing = new Set(
        (await tx.loan.findMany({ where: { larId }, select: { id: true } })).map(l => l.id)
      );
      const kept = list.map(l => l.id).filter(id => existing.has(id));
      await tx.collateral.deleteMany({ where: { larId } });
      await tx.creditException.deleteMany({ where: { larId } });
      await tx.loan.deleteMany({ where: { larId, id: { notIn: kept } } });

      for (let i = 0; i < list.length; i++) {
        const l = list[i];
        const total = money(l.total_loan_amount);
        const participation = money(l.less_participation);

        const data = {
            larId,
            loanNumber: str(l.loan_number),
            loanRequest: str(l.loan_request),
            loanType: str(l.loan_type),
            loanDescription: str(l.loan_description),
            totalLoanAmount: total,
            currentRiskRating: str(l.current_risk_rating),
            proposedRiskRating: str(l.proposed_risk_rating),
            lessParticipation: participation,
            // Net amount is Total Loan Amount less Participation.
            netLoanAmount: Math.round((total - participation) * 100) / 100,
            sncSyndicationParticipation: str(l.snc_syndication_participation),
            participantBanks: str(l.participant_banks),
            loanPurpose: str(l.loan_purpose),
            repaymentTerms: str(l.repayment_terms),
            termMaturity: str(l.term_maturity),
            sourceRepaymentPrimary: str(l.source_repayment_primary),
            sourceRepaymentSecondary: str(l.source_repayment_secondary),
            interestReserve: str(l.interest_reserve),
            initialInterestReserveAmt: money(l.initial_interest_reserve_amt),
            interestRate: num(l.interest_rate),
            interestRateIndex: str(l.interest_rate_index),
            availableFloating: str(l.available_floating),
            fixedOrFloating: str(l.fixed_or_floating),
            loanFees: money(l.loan_fees),
            spread: str(l.spread),
            employeeOrRegO: str(l.employee_or_reg_o),
            bankVendor: str(l.bank_vendor),
            appraiser: str(l.appraiser),
            leveragedLoan: str(l.leveraged_loan),
            esopLoan: str(l.esop_loan),
            befdBorrower: str(l.befd_borrower),
            purposeCode: str(l.purpose_code),
            productType: str(l.product_type),
            callReportType: str(l.call_report_type),
            concentrationCode: str(l.concentration_code),
            naics: str(l.naics),
            hvcre: str(l.hvcre),
            envQuestion: str(l.env_question),
            keyFinancialMetric: str(l.key_financial_metric),
            keyFinancialMetricValue: num(l.key_financial_metric_value),
            noiSourceDate: str(l.noi_source_date),
            firstLienSfr: str(l.first_lien_sfr),
            capRate: str(l.cap_rate),
            noiDate: date(l.noi_date),
            additionalComments: str(l.additional_comments),
            environmentalConcerns: str(l.environmental_concerns),
            conditionsToClose: str(l.conditions_to_close),
            combinedLtv: num(l.combined_ltv),
            combinedLtc: num(l.combined_ltc),
            displayOrder: i,
            collateral: {
              create: (l.collateral || []).map((c, j) => {
                const value = money(c.value);
                const cost = money(c.cost);
                const rate = num(c.proposed_advance_rate, 0);
                const liens = money(c.prior_liens);
                return {
                  larId,
                  collateralTypePrimary: str(c.collateral_type_primary),
                  collateralTypeSecondary: str(c.collateral_type_secondary),
                  collateralDescription: str(c.collateral_description),
                  value,
                  valuationType: str(c.valuation_type),
                  cost,
                  proposedAdvanceRate: num(c.proposed_advance_rate),
                  priorLiens: liens,
                  // Advance rate applied to value/cost, less any prior liens.
                  netMarginValue: Math.round(((value * rate) / 100 - liens) * 100) / 100,
                  netMarginCost: Math.round(((cost * rate) / 100 - liens) * 100) / 100,
                  valuationDate: date(c.valuation_date),
                  appraiser: str(c.appraiser),
                  displayOrder: j,
                };
              }),
            },
            exceptions: {
              create: (l.exceptions || []).map((e, j) => ({
                larId,
                exceptionName: str(e.exception_name),
                action: str(e.action),
                loanNumber: str(e.loan_number),
                compensatingFactor: str(e.compensating_factor),
                displayOrder: j,
              })),
            },
        };

        if (existing.has(l.id)) {
          await tx.loan.update({ where: { id: l.id }, data });
        } else {
          await tx.loan.create({ data });
        }
      }

      return tx.loan.findMany({
        where: { larId },
        orderBy: { displayOrder: 'asc' },
        include: {
          collateral: { orderBy: { displayOrder: 'asc' } },
          exceptions: { orderBy: { displayOrder: 'asc' } },
        },
      });
    });

    res.json(rows.map(loanToApi));
  } catch (err) {
    console.error('Save loans error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/:id/signatures', authenticate, async (req, res) => {
  try {
    const list = Array.isArray(req.body.signatures) ? req.body.signatures : [];
    const larId = req.params.id;

    await prisma.$transaction(
      list.map(s =>
        prisma.approvalSignature.updateMany({
          where: { id: s.id, larId },
          data: {
            typedName: str(s.typed_name),
            signature: str(s.signature),
            signatureDate: date(s.signature_date),
          },
        })
      )
    );

    const rows = await prisma.approvalSignature.findMany({
      where: { larId },
      orderBy: { displayOrder: 'asc' },
    });
    res.json(rows.map(signatureToApi));
  } catch (err) {
    console.error('Save signatures error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/:id', authenticate, async (req, res) => {
  try {
    await prisma.larRequest.update({
      where: { id: req.params.id },
      data: { isActive: false, updatedById: req.user.id },
    });
    res.json({ message: 'Request deleted' });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Request not found' });
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
