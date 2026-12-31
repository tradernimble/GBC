const { prisma } = require('../config/prisma');

const include = {
  borrowers: { orderBy: { displayOrder: 'asc' } },
  guarantors: { orderBy: { displayOrder: 'asc' } },
  exceptions: { orderBy: { displayOrder: 'asc' } },
};

/**
 * Keeps one Loan Code Worksheet per loan. Fields that come from the request are
 * refreshed; fields typed on the worksheet itself are left alone. An approved
 * request is frozen, so its existing worksheets are not rewritten.
 *
 * @returns worksheets in loan order, or null when the request does not exist.
 */
async function syncWorksheets(larId) {
  return prisma.$transaction(async (tx) => {
    // Two page loads at once must not both create the same worksheet.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${larId}))`;

    const lar = await tx.larRequest.findUnique({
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
    if (!lar) return null;

    const rmName = lar.relationshipManager
      ? `${lar.relationshipManager.firstName} ${lar.relationshipManager.lastName}`
      : null;
    // Left blank when the question was not answered on the LAR.
    const reviewFlag = lar.servesAsAnnualReview == null ? null : lar.servesAsAnnualReview ? 'YES' : 'NO';

    const unclaimed = await tx.lcwRecord.findMany({ where: { larId }, orderBy: { createdAt: 'asc' } });
    const claim = (test) => {
      const i = unclaimed.findIndex(test);
      return i < 0 ? null : unclaimed.splice(i, 1)[0];
    };

    const ids = [];
    for (const loan of lar.loans) {
      const record = claim(w => w.loanId === loan.id)
        // Worksheets generated before loans kept their ids have no link.
        || claim(w => !w.loanId && w.loanNumber === loan.loanNumber);

      if (record && lar.status === 'Approved') {
        ids.push(record.id);
        continue;
      }

      const collateral = loan.collateral[0];
      const data = {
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
        primaryCollateralType: collateral?.collateralTypePrimary ?? null,
        secondaryCollateralType: collateral?.collateralTypeSecondary ?? null,
        purposeCode: loan.purposeCode,
        productType: loan.productType,
        callReportCode: loan.callReportType,
        concentrationCode: loan.concentrationCode,
        naics: loan.naics,
      };

      const saved = record
        ? await tx.lcwRecord.update({ where: { id: record.id }, data })
        : await tx.lcwRecord.create({ data: { larId, ...data } });
      ids.push(saved.id);

      const lcwId = saved.id;
      await tx.lcwBorrower.deleteMany({ where: { lcwId } });
      await tx.lcwGuarantor.deleteMany({ where: { lcwId } });
      await tx.lcwException.deleteMany({ where: { lcwId } });
      await tx.lcwBorrower.createMany({
        data: lar.borrowers.map((b, i) => ({
          lcwId,
          borrowerName: b.borrowerName,
          annualRevenuePastYear: b.annualRevenuePrior,
          annualRevenue2ndYear: b.annualRevenue2yrPrior,
          displayOrder: i,
        })),
      });
      await tx.lcwGuarantor.createMany({
        data: lar.guarantors.map((g, i) => ({ lcwId, guarantorName: g.guarantorName, displayOrder: i })),
      });
      await tx.lcwException.createMany({
        data: loan.exceptions.map((e, i) => ({
          lcwId, exceptionName: e.exceptionName, exceptionAction: e.action, displayOrder: i,
        })),
      });
    }

    // Whatever is left belongs to a loan that has since been removed.
    if (unclaimed.length) {
      await tx.lcwRecord.deleteMany({ where: { id: { in: unclaimed.map(w => w.id) } } });
    }

    const rows = await tx.lcwRecord.findMany({ where: { id: { in: ids } }, include });
    return ids.map(id => rows.find(r => r.id === id));
  });
}

module.exports = { syncWorksheets };
