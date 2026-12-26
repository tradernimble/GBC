/*
 * Demo data — sample users and loan approval requests for a walkthrough.
 *
 * This is NOT part of the normal seed. `seed.js` installs what a real bank
 * needs on a blank install (roles, reference lists, branding, one admin).
 * This script adds fictional content on top so the dashboard, the approval
 * workflow and the AMP/RES/IAF tabs can be demonstrated with something in them.
 *
 *   node prisma/seed-demo.js            create the demo data
 *   node prisma/seed-demo.js --reset    remove the previous demo data, then create it again
 *
 * Everything it writes is owned by the demo users it creates, and --reset only
 * deletes requests created by those accounts. Requests entered by real users,
 * including the admin, are never touched.
 *
 * Do not run this on a live bank's database.
 */

const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');
const { hashPassword, normalizeUsername, validatePassword } = require('../src/utils/credentials');

const prisma = new PrismaClient();

const RESET = process.argv.includes('--reset');

// ---------------------------------------------------------------- helpers

const day = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * day);
const daysAhead = (n) => new Date(Date.now() + n * day);

// A password for the demo accounts. One shared password keeps the walkthrough
// simple; it is random so that a demo left running is not a known way in.
function randomPassword() {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digit = '23456789';
  const symbol = '!@#$%^&*?-_';
  const all = upper + lower + digit + symbol;
  const pick = (set) => set[crypto.randomInt(set.length)];

  const chars = [pick(upper), pick(lower), pick(digit), pick(symbol)];
  while (chars.length < 16) chars.push(pick(all));

  // Fisher-Yates, so the guaranteed characters are not always in front.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

// The reference number must come from the same counter the application uses,
// or the next real request would collide with a demo one.
async function nextRefNo(tx) {
  const prefix = process.env.LAR_REF_PREFIX || 'LAR';
  const pad = Number(process.env.LAR_REF_PAD) || 4;
  const counter = await tx.refCounter.upsert({
    where: { name: 'lar_ref' },
    update: { value: { increment: 1 } },
    create: { name: 'lar_ref', value: 1 },
  });
  return `${prefix}${String(counter.value).padStart(pad, '0')}`;
}

// ---------------------------------------------------------------- users

const DEMO_USERS = [
  { username: 'u.carter',   firstName: 'Nia',    lastName: 'Carter',   role: 'Underwriter' },
  { username: 'r.patel',    firstName: 'Arjun',  lastName: 'Patel',    role: 'Relationship Manager' },
  { username: 'r.donnelly', firstName: 'Maeve',  lastName: 'Donnelly', role: 'Relationship Manager' },
  { username: 'l.brooks',   firstName: 'Tomas',  lastName: 'Brooks',   role: 'Line Of Business Leader' },
  { username: 's.okafor',   firstName: 'Ada',    lastName: 'Okafor',   role: 'Senior Credit Officer' },
  { username: 'd.nair',     firstName: 'Priya',  lastName: 'Nair',     role: 'Director of Enterprise Risk' },
  { username: 'c.whitlock', firstName: 'Grant',  lastName: 'Whitlock', role: 'Chief Risk Officer' },
];

// The seven signature rows the application creates for every request.
const SIGNATURE_ROLES = [
  'Underwriter',
  'Relationship Manager',
  'Line Of Business Leader',
  'Senior Credit Officer',
  'Director of Enterprise Risk',
  'Chief Risk/Credit Officer',
  'Other Approval Authority',
];

// Which signature rows are already signed at each point in the workflow.
const SIGNED_BY_STATUS = {
  'Draft': [],
  'Submitted': ['Underwriter'],
  'Pending SCO': ['Underwriter', 'Relationship Manager', 'Line Of Business Leader'],
  'Pending Final': ['Underwriter', 'Relationship Manager', 'Line Of Business Leader', 'Senior Credit Officer'],
  'Approved': SIGNATURE_ROLES.slice(0, 6),
};

// Who is waiting on each status, for the notification rows.
const WAITING_ON = {
  'Submitted': ['Relationship Manager'],
  'Pending SCO': ['Senior Credit Officer'],
  'Pending Final': ['Director of Enterprise Risk', 'Chief Risk Officer'],
};

// ---------------------------------------------------------------- requests

/*
 * Five requests, one at each point in the workflow, so the dashboard filter and
 * the approval panel both have something to show. Figures are fictional but
 * internally consistent: net margin = value x advance rate - prior liens, and
 * the proposed total credit exposure matches the loans on the request.
 */
const REQUESTS = [
  {
    key: 'riverbend',
    status: 'Approved',
    preparedBy: 'u.carter',
    relationshipManager: 'r.patel',
    submittedDaysAgo: 48,
    approvedDaysAgo: 31,
    lar: {
      relationshipStatus: 'Existing Customer',
      originatingBank: 'Georgia Banking Company',
      lobBranch: 'Commercial',
      sponsor: 'Riverbend Holdings LLC',
      businessTypeOccupation: 'Multi-tenant industrial warehousing',
      tceRelationshipName: 'Riverbend Industrial',
      tceRelationshipCode: 'TCE-104772',
      totalCreditExposureCurrent: '2850000.00',
      totalCreditExposureProposed: '6100000.00',
      achExposureCurrent: '150000.00',
      achExposureProposed: '250000.00',
      approvedAchRelationshipName: 'Riverbend Industrial',
      servesAsAnnualReview: true,
      parentCisNumber: 'CIS-88142',
      parentName: 'Riverbend Holdings LLC',
      currentRiskRating: '4-Satisfactory',
      proposedRiskRating: '3-Good',
      additionalComments:
        'Occupancy has held above 92% for eight consecutive quarters. Sponsor has '
        + 'contributed $1.4MM of cash equity since the prior review.',
      environmentalConcerns:
        'Phase I completed 14 Feb; no recognised environmental conditions. No Phase II required.',
      conditionsToClose:
        'Satisfactory title commitment; evidence of property insurance naming the bank as '
        + 'mortgagee; executed assignment of leases and rents.',
    },
    borrowers: [
      {
        borrowerName: 'Riverbend Industrial Park LLC',
        annualRevenuePrior: '4120000.00',
        annualRevenue2yrPrior: '3680000.00',
        typeOfEntity: 'LLC',
        ofacAlert: 'No Match',
        consolidatedFs: 'Yes',
        loanNumber: '0041-882301',
      },
    ],
    guarantors: [
      { guarantorName: 'Riverbend Holdings LLC', guaranteeType: 'Unlimited', ofacAlert: 'No Match' },
      { guarantorName: 'Dale R. Hutchins', guaranteeType: 'Limited', ofacAlert: 'No Match' },
    ],
    loans: [
      {
        loanNumber: '0041-882301',
        loanRequest: 'Renewal',
        loanType: 'Term - P&I',
        loanDescription: 'Real Estate Secured: Commercial',
        totalLoanAmount: '4350000.00',
        currentRiskRating: '4-Satisfactory',
        proposedRiskRating: '3-Good',
        lessParticipation: '0.00',
        netLoanAmount: '4350000.00',
        sncSyndicationParticipation: 'No',
        loanPurpose: 'Refinance of existing term debt secured by a 118,000 sq ft industrial park.',
        repaymentTerms: '240-month amortisation, 60-month maturity, monthly principal and interest.',
        termMaturity: '60 months',
        sourceRepaymentPrimary: 'Net operating income from tenant leases',
        sourceRepaymentSecondary: 'Guarantor liquidity and outside cash flow',
        interestReserve: 'No',
        interestRate: '7.1500',
        interestRateIndex: 'WSJ Prime',
        fixedOrFloating: 'Floating',
        loanFees: '21750.00',
        spread: 'Prime + 0.25%',
        employeeOrRegO: 'None',
        purposeCode: 'Refinance',
        productType: 'Commercial Loan',
        keyFinancialMetric: 'NOI Actual',
        keyFinancialMetricValue: '1.4200',
        noiSourceDate: 'CPA Prepared — FYE 31 Dec',
        hvcre: 'No',
        combinedLtv: '0.6710',
        collateral: [
          {
            collateralTypePrimary: 'Real Estate - Commercial',
            collateralDescription: '118,000 sq ft industrial park, 4400 Rockdale Industrial Blvd',
            value: '6500000.00',
            valuationType: 'Appraised Value As Is',
            cost: '5900000.00',
            proposedAdvanceRate: '0.7500',
            priorLiens: '525000.00',
            netMarginValue: '4350000.00',
            netMarginCost: '3900000.00',
            valuationDaysAgo: 96,
            appraiser: 'Cushman Valuation Group',
          },
        ],
      },
      {
        loanNumber: '0041-882302',
        loanRequest: 'Increase',
        loanType: 'Revolving Line of Credit',
        loanDescription: 'Commercial & Industrial',
        totalLoanAmount: '1750000.00',
        currentRiskRating: '4-Satisfactory',
        proposedRiskRating: '3-Good',
        lessParticipation: '0.00',
        netLoanAmount: '1750000.00',
        sncSyndicationParticipation: 'No',
        loanPurpose: 'Working capital line supporting tenant improvement allowances.',
        repaymentTerms: 'Interest only monthly, principal due at maturity.',
        termMaturity: '12 months',
        sourceRepaymentPrimary: 'Operating cash flow',
        sourceRepaymentSecondary: 'Borrowing base collections',
        interestReserve: 'No',
        interestRate: '8.0000',
        interestRateIndex: 'WSJ Prime',
        fixedOrFloating: 'Floating',
        loanFees: '8750.00',
        spread: 'Prime + 1.10%',
        employeeOrRegO: 'None',
        purposeCode: 'Working Capital',
        productType: 'Line of Credit',
        hvcre: 'No',
        collateral: [
          {
            collateralTypePrimary: 'Assignment of Lease',
            collateralDescription: 'Assignment of leases and rents, all tenants',
            value: '2400000.00',
            valuationType: 'Market Value',
            proposedAdvanceRate: '0.8000',
            priorLiens: '0.00',
            netMarginValue: '1920000.00',
            valuationDaysAgo: 96,
          },
        ],
      },
    ],
    exceptions: [
      {
        exceptionName: 'B03-Financial Reporting',
        action: 'Maintain',
        loanNumber: '0041-882301',
        compensatingFactor:
          'Borrower-prepared interim statements accepted in place of reviewed statements; '
          + 'offset by assignment of rents and a debt service coverage ratio of 1.42x.',
      },
    ],
    amp: {
      lastAnnualReviewDaysAgo: 31,
      nextAnnualReviewDaysAhead: 334,
      achApprovalDaysAgo: 31,
      achMaturityDaysAhead: 334,
      facility1: 'Term loan — 0041-882301',
      facility2: 'Revolving line — 0041-882302',
      guarantors: 'Riverbend Holdings LLC (unlimited); Dale R. Hutchins (limited, $750M)',
      closingRequirements: 'Title policy, flood determination, executed assignment of rents.',
      entityType: 'LLC',
      fiscalYearEnd: '31 December',
      ampComment: 'Reporting has arrived on time for the last four periods.',
      ampRm: 'Arjun Patel',
      ampDateDaysAgo: 31,
      financialReporting: [
        {
          financial: 'Year-end Financials', forField: 'Riverbend Industrial Park LLC', quality: 'B',
          frequency: 'Annually', days: '120', periodEnd: 'FYE',
          lastInFileDaysAgo: 142, nextOweDaysAhead: 223, nextDueDaysAhead: 223,
          additionalComment: 'CPA reviewed.',
        },
        {
          financial: 'Interim Financials', forField: 'Riverbend Industrial Park LLC', quality: 'C',
          frequency: 'Quarterly', days: '45', periodEnd: 'FQE',
          lastInFileDaysAgo: 38, nextOweDaysAhead: 52, nextDueDaysAhead: 52,
        },
        {
          financial: 'Rent Roll', forField: 'Riverbend Industrial Park LLC', quality: 'C',
          frequency: 'Semi-Annually', days: '30', periodEnd: 'FQE',
          lastInFileDaysAgo: 38, nextOweDaysAhead: 142, nextDueDaysAhead: 142,
        },
        {
          financial: 'Personal Tax Returns', forField: 'Dale R. Hutchins', quality: 'B',
          frequency: 'Annually', days: '30', periodEnd: 'Days of Filing',
          lastInFileDaysAgo: 196, nextOweDaysAhead: 169, nextDueDaysAhead: 169,
        },
      ],
      covenants: [
        { type: 'Coverage', ratio: 'DSC not less than 1.20x', defined: 'NOI / annual debt service', whenMeasured: 'Annually at FYE' },
        { type: 'Leverage', ratio: 'Debt / EBITDA not more than 4.00x', defined: 'Total funded debt / trailing twelve month EBITDA', whenMeasured: 'Quarterly' },
      ],
    },
    res: {
      totalExposureCommit: '6350000.00',
      totalExposurePrincipal: '4612000.00',
      loanExposure: [
        {
          borrowerNumber: 'CIS-88142', relationship: 'Borrower', tceCode: 'TCE-104772',
          borrowerName: 'Riverbend Industrial Park LLC', loanNumber: '0041-882301',
          officer: 'Arjun Patel', originDaysAgo: 1461, maturityDaysAhead: 1826,
          product: 'Commercial Loan', proposedRiskRating: '3-Good', interestRate: '7.1500',
          loanAmount: '4350000.00', commit: '4350000.00', principal: '4350000.00', available: '0.00',
        },
        {
          borrowerNumber: 'CIS-88142', relationship: 'Borrower', tceCode: 'TCE-104772',
          borrowerName: 'Riverbend Industrial Park LLC', loanNumber: '0041-882302',
          officer: 'Arjun Patel', originDaysAgo: 731, maturityDaysAhead: 365,
          product: 'Line of Credit', proposedRiskRating: '3-Good', interestRate: '8.0000',
          loanAmount: '1750000.00', commit: '1750000.00', principal: '262000.00', available: '1488000.00',
        },
        {
          borrowerNumber: 'CIS-88143', relationship: 'Affiliate', tceCode: 'TCE-104772',
          borrowerName: 'Hutchins Equipment Leasing LLC', loanNumber: '0041-771904',
          officer: 'Arjun Patel', originDaysAgo: 1096, maturityDaysAhead: 548,
          product: 'Commercial Loan', proposedRiskRating: '4-Satisfactory', interestRate: '6.9000',
          loanAmount: '250000.00', commit: '250000.00', principal: '0.00', available: '250000.00',
        },
      ],
      borrowerExposure: [
        { borrowerNumber: 'CIS-88142', borrowerName: 'Riverbend Industrial Park LLC', exposure: '6100000.00' },
        { borrowerNumber: 'CIS-88143', borrowerName: 'Hutchins Equipment Leasing LLC', exposure: '250000.00' },
      ],
      depositAccounts: [
        { accountType: 'non_interest_bearing', borrowerNumber: 'CIS-88142', accountNumber: '****4417', accountCategory: 'Commercial Operating', avgBalance: '412000.00' },
        { accountType: 'interest_bearing', borrowerNumber: 'CIS-88142', accountNumber: '****9902', accountCategory: 'Money Market', avgBalance: '186500.00' },
        { accountType: 'interest_bearing', borrowerNumber: 'CIS-88143', accountNumber: '****2240', accountCategory: 'Business Savings', avgBalance: '48200.00' },
      ],
    },
    // An interim approval raised after the request was approved.
    iaf: {
      sponsor: 'Riverbend Holdings LLC',
      address: '4400 Rockdale Industrial Blvd, Conyers, GA 30012',
      lobBranch: 'Commercial',
      iafDaysAgo: 9,
      currentRiskRating: '3-Good',
      proposedRiskRating: '3-Good',
      rm: 'Arjun Patel',
      originalLarDaysAgo: 48,
      originalLarApprovalDaysAgo: 31,
      justification:
        'Sponsor requests a 90-day extension of the revolving line maturity to align it with '
        + 'the term loan anniversary. No change to pricing, collateral or guarantor support.',
      approvalRm: 'Arjun Patel',
      status: 'Pending Final',
      summaryItems: [
        { termName: 'Maturity', asOriginallyApproved: '12 months from closing', proposed: '15 months from closing' },
        { termName: 'Commitment amount', asOriginallyApproved: '$1,750,000', proposed: '$1,750,000 (no change)' },
        { termName: 'Interest rate', asOriginallyApproved: 'Prime + 1.10%', proposed: 'Prime + 1.10% (no change)' },
      ],
    },
  },

  {
    key: 'copperline',
    status: 'Pending Final',
    preparedBy: 'u.carter',
    relationshipManager: 'r.donnelly',
    submittedDaysAgo: 12,
    lar: {
      relationshipStatus: 'Existing Relationship, New Customer',
      originatingBank: 'Georgia Primary Bank',
      lobBranch: 'Community & Small Business Banking',
      sponsor: 'Copperline Foods Inc.',
      businessTypeOccupation: 'Specialty food manufacturing and co-packing',
      tceRelationshipName: 'Copperline Foods',
      tceRelationshipCode: 'TCE-119304',
      totalCreditExposureCurrent: '0.00',
      totalCreditExposureProposed: '2400000.00',
      achExposureCurrent: '0.00',
      achExposureProposed: '125000.00',
      currentRiskRating: '5-Watch',
      proposedRiskRating: '4-Satisfactory',
      additionalComments:
        'New borrower referred by an existing depositor. Trailing twelve month EBITDA of '
        + '$684M against proposed debt service of $392M.',
      environmentalConcerns: 'Leased facility; transaction screen completed, no concerns noted.',
      conditionsToClose:
        'UCC-1 on all business assets; landlord waiver; key-person life insurance assigned to the bank.',
    },
    borrowers: [
      {
        borrowerName: 'Copperline Foods Inc.',
        annualRevenuePrior: '8940000.00',
        annualRevenue2yrPrior: '7210000.00',
        typeOfEntity: 'Corporation',
        ofacAlert: 'No Match',
        consolidatedFs: 'No',
        loanNumber: '0041-903455',
      },
    ],
    guarantors: [
      { guarantorName: 'Marguerite Ellison', guaranteeType: 'Unlimited', ofacAlert: 'No Match' },
    ],
    loans: [
      {
        loanNumber: '0041-903455',
        loanRequest: 'New Loan',
        loanType: 'Term - P&I',
        loanDescription: 'Commercial & Industrial',
        totalLoanAmount: '1600000.00',
        proposedRiskRating: '4-Satisfactory',
        lessParticipation: '0.00',
        netLoanAmount: '1600000.00',
        sncSyndicationParticipation: 'No',
        loanPurpose: 'Purchase of a high-speed packaging line and related plant modifications.',
        repaymentTerms: '84-month amortisation, monthly principal and interest.',
        termMaturity: '84 months',
        sourceRepaymentPrimary: 'Operating cash flow',
        sourceRepaymentSecondary: 'Guarantor support',
        interestReserve: 'No',
        interestRate: '7.6500',
        interestRateIndex: 'WSJ Prime',
        fixedOrFloating: 'Fixed',
        loanFees: '16000.00',
        spread: 'Fixed 7.65%',
        employeeOrRegO: 'None',
        purposeCode: 'Expansion',
        productType: 'Commercial Loan',
        keyFinancialMetric: 'Global DSC',
        keyFinancialMetricValue: '1.7400',
        hvcre: 'No',
        collateral: [
          {
            collateralTypePrimary: 'Equipment',
            collateralDescription: 'Krones packaging line, serial KRN-44821, plus ancillary conveyors',
            value: '1850000.00',
            valuationType: 'Cost',
            cost: '1850000.00',
            proposedAdvanceRate: '0.8000',
            priorLiens: '0.00',
            netMarginValue: '1480000.00',
            netMarginCost: '1480000.00',
            valuationDaysAgo: 24,
          },
        ],
      },
      {
        loanNumber: '0041-903456',
        loanRequest: 'New Loan',
        loanType: 'Revolving Line of Credit',
        loanDescription: 'Commercial & Industrial',
        totalLoanAmount: '800000.00',
        proposedRiskRating: '4-Satisfactory',
        lessParticipation: '0.00',
        netLoanAmount: '800000.00',
        sncSyndicationParticipation: 'No',
        loanPurpose: 'Seasonal working capital against receivables and inventory.',
        repaymentTerms: 'Interest only monthly; borrowing base governed.',
        termMaturity: '12 months',
        sourceRepaymentPrimary: 'Collection of accounts receivable',
        sourceRepaymentSecondary: 'Inventory conversion',
        interestReserve: 'No',
        interestRate: '8.2500',
        interestRateIndex: 'WSJ Prime',
        fixedOrFloating: 'Floating',
        loanFees: '4000.00',
        spread: 'Prime + 1.35%',
        employeeOrRegO: 'None',
        purposeCode: 'Working Capital',
        productType: 'Line of Credit',
        hvcre: 'No',
        collateral: [
          {
            collateralTypePrimary: 'Inventory',
            collateralTypeSecondary: 'Equipment',
            collateralDescription: 'Eligible accounts receivable under 90 days and finished goods inventory',
            value: '1420000.00',
            valuationType: 'Book Value',
            proposedAdvanceRate: '0.6000',
            priorLiens: '0.00',
            netMarginValue: '852000.00',
            valuationDaysAgo: 24,
          },
        ],
      },
    ],
    exceptions: [
      {
        exceptionName: 'B01-LTV Margining',
        action: 'Add',
        loanNumber: '0041-903455',
        compensatingFactor:
          'Advance rate of 80% on new equipment at cost exceeds the 75% policy limit; '
          + 'offset by an unlimited guarantee and global debt service coverage of 1.74x.',
      },
      {
        exceptionName: 'B05-Guarantor',
        action: 'Add',
        loanNumber: '0041-903456',
        compensatingFactor:
          'Single guarantor rather than the two required for a new relationship; guarantor '
          + 'liquidity of $1.2MM covers twelve months of debt service.',
      },
    ],
    amp: {
      nextAnnualReviewDaysAhead: 353,
      facility1: 'Equipment term loan — 0041-903455',
      facility2: 'Revolving line — 0041-903456',
      guarantors: 'Marguerite Ellison (unlimited)',
      closingRequirements: 'UCC-1 filing, landlord waiver, assigned life insurance.',
      entityType: 'Corporation',
      fiscalYearEnd: '30 June',
      ampComment: 'New relationship — first reporting cycle begins at closing.',
      ampRm: 'Maeve Donnelly',
      financialReporting: [
        {
          financial: 'Year-end Financials', forField: 'Copperline Foods Inc.', quality: 'B',
          frequency: 'Annually', days: '120', periodEnd: 'FYE', nextOweDaysAhead: 243, nextDueDaysAhead: 243,
        },
        {
          financial: 'Borrowing Base Certificate', forField: 'Copperline Foods Inc.', quality: 'C',
          frequency: 'Monthly', days: '20', periodEnd: 'FQE', nextOweDaysAhead: 20, nextDueDaysAhead: 20,
          additionalComment: 'Required while the line is outstanding.',
        },
        {
          financial: 'AR Aging Report', forField: 'Copperline Foods Inc.', quality: 'C',
          frequency: 'Monthly', days: '20', periodEnd: 'FQE', nextOweDaysAhead: 20, nextDueDaysAhead: 20,
        },
      ],
      covenants: [
        { type: 'Coverage', ratio: 'Global DSC not less than 1.25x', defined: 'EBITDA less distributions / annual debt service', whenMeasured: 'Annually at FYE' },
        { type: 'Liquidity', ratio: 'Guarantor liquidity not less than $500,000', defined: 'Cash and marketable securities', whenMeasured: 'Annually' },
      ],
    },
    res: {
      totalExposureCommit: '2400000.00',
      totalExposurePrincipal: '1600000.00',
      loanExposure: [
        {
          borrowerNumber: 'CIS-91330', relationship: 'Borrower', tceCode: 'TCE-119304',
          borrowerName: 'Copperline Foods Inc.', loanNumber: '0041-903455',
          officer: 'Maeve Donnelly', maturityDaysAhead: 2556,
          product: 'Commercial Loan', proposedRiskRating: '4-Satisfactory', interestRate: '7.6500',
          loanAmount: '1600000.00', commit: '1600000.00', principal: '1600000.00', available: '0.00',
        },
        {
          borrowerNumber: 'CIS-91330', relationship: 'Borrower', tceCode: 'TCE-119304',
          borrowerName: 'Copperline Foods Inc.', loanNumber: '0041-903456',
          officer: 'Maeve Donnelly', maturityDaysAhead: 365,
          product: 'Line of Credit', proposedRiskRating: '4-Satisfactory', interestRate: '8.2500',
          loanAmount: '800000.00', commit: '800000.00', principal: '0.00', available: '800000.00',
        },
      ],
      borrowerExposure: [
        { borrowerNumber: 'CIS-91330', borrowerName: 'Copperline Foods Inc.', exposure: '2400000.00' },
      ],
      depositAccounts: [
        { accountType: 'non_interest_bearing', borrowerNumber: 'CIS-91330', accountNumber: '****7781', accountCategory: 'Commercial Operating', avgBalance: '96400.00' },
      ],
    },
  },

  {
    key: 'tidewater',
    status: 'Pending SCO',
    preparedBy: 'u.carter',
    relationshipManager: 'r.patel',
    submittedDaysAgo: 5,
    lar: {
      relationshipStatus: 'New Relationship',
      originatingBank: 'Tandem Bank',
      lobBranch: 'Retail - BUCKHEAD FINANCIAL CNTR',
      sponsor: 'Tidewater Residential Group',
      businessTypeOccupation: 'Residential construction — for-sale housing',
      tceRelationshipName: 'Tidewater Residential',
      tceRelationshipCode: 'TCE-120918',
      totalCreditExposureCurrent: '0.00',
      totalCreditExposureProposed: '3200000.00',
      currentRiskRating: '5-Watch',
      proposedRiskRating: '4-Satisfactory',
      additionalComments:
        'Twelve-unit townhome development. Six units are under binding contract at an '
        + 'average price of $432M. Builder has completed four comparable projects since 2019.',
      environmentalConcerns: 'Phase I ordered; report expected before closing.',
      conditionsToClose:
        'Receipt and satisfactory review of Phase I; executed construction contract with a '
        + 'guaranteed maximum price; builder risk insurance.',
    },
    borrowers: [
      {
        borrowerName: 'Tidewater Residential Group LLC',
        annualRevenuePrior: '12400000.00',
        annualRevenue2yrPrior: '9850000.00',
        typeOfEntity: 'LLC',
        ofacAlert: 'No Match',
        consolidatedFs: 'No',
        loanNumber: '0041-911220',
      },
    ],
    guarantors: [
      { guarantorName: 'Tidewater Holdings LP', guaranteeType: 'Unlimited', ofacAlert: 'No Match' },
      { guarantorName: 'Samuel A. Reyes', guaranteeType: 'Limited', ofacAlert: 'N/A - Non-Record' },
    ],
    loans: [
      {
        loanNumber: '0041-911220',
        loanRequest: 'New Loan',
        loanType: 'Construction',
        loanDescription: 'Real Estate Secured: 1-4 Family Construction',
        totalLoanAmount: '3200000.00',
        proposedRiskRating: '4-Satisfactory',
        lessParticipation: '0.00',
        netLoanAmount: '3200000.00',
        sncSyndicationParticipation: 'No',
        loanPurpose: 'Construction of twelve attached townhome units at Ashford Commons.',
        repaymentTerms: 'Interest only during construction; unit release prices applied to principal.',
        termMaturity: '24 months',
        sourceRepaymentPrimary: 'Sale of completed units',
        sourceRepaymentSecondary: 'Conversion to permanent financing',
        interestReserve: 'Yes - Bank Funded',
        initialInterestReserveAmt: '184000.00',
        interestRate: '8.5000',
        interestRateIndex: 'WSJ Prime',
        fixedOrFloating: 'Floating',
        loanFees: '32000.00',
        spread: 'Prime + 1.60%',
        employeeOrRegO: 'None',
        purposeCode: 'Expansion',
        productType: 'Commercial Loan',
        keyFinancialMetric: 'Standalone DSC',
        keyFinancialMetricValue: '1.1500',
        firstLienSfr: 'Yes',
        hvcre: 'Yes',
        combinedLtc: '0.7800',
        combinedLtv: '0.6900',
        collateral: [
          {
            collateralTypePrimary: 'Real Estate - Residential',
            collateralDescription: '2.4 acres with twelve platted townhome lots, Ashford Commons',
            value: '4640000.00',
            valuationType: 'Appraised Value As Is',
            cost: '4100000.00',
            proposedAdvanceRate: '0.7000',
            priorLiens: '0.00',
            netMarginValue: '3248000.00',
            netMarginCost: '2870000.00',
            valuationDaysAgo: 41,
            appraiser: 'Peachtree Appraisal Associates',
          },
        ],
      },
    ],
    exceptions: [
      {
        exceptionName: 'B02-Collateral',
        action: 'Add',
        loanNumber: '0041-911220',
        compensatingFactor:
          'HVCRE classification applies; borrower contributed equity of 22% of cost, above '
          + 'the 15% regulatory minimum, and six of twelve units are pre-sold.',
      },
    ],
    amp: {
      nextAnnualReviewDaysAhead: 360,
      facility1: 'Construction loan — 0041-911220',
      guarantors: 'Tidewater Holdings LP (unlimited); Samuel A. Reyes (limited, $1MM)',
      closingRequirements: 'Phase I, GMP contract, builder risk insurance, title with pending disbursement.',
      entityType: 'LLC',
      fiscalYearEnd: '31 December',
      ampComment: 'Monthly inspection reports required with each draw request.',
      ampRm: 'Arjun Patel',
      financialReporting: [
        {
          financial: 'Interim Financials', forField: 'Tidewater Residential Group LLC', quality: 'C',
          frequency: 'Quarterly', days: '45', periodEnd: 'FQE', nextOweDaysAhead: 45, nextDueDaysAhead: 45,
        },
        {
          financial: 'Contingent Debt Schedule', forField: 'Tidewater Holdings LP', quality: 'C',
          frequency: 'Annually', days: '90', periodEnd: 'FYE', nextOweDaysAhead: 272, nextDueDaysAhead: 272,
        },
      ],
      covenants: [
        { type: 'Other', ratio: 'Minimum six units under contract', defined: 'Binding purchase contracts with non-refundable deposits', whenMeasured: 'Quarterly' },
      ],
    },
    res: {
      totalExposureCommit: '3200000.00',
      totalExposurePrincipal: '0.00',
      loanExposure: [
        {
          borrowerNumber: 'CIS-92011', relationship: 'Borrower', tceCode: 'TCE-120918',
          borrowerName: 'Tidewater Residential Group LLC', loanNumber: '0041-911220',
          officer: 'Arjun Patel', maturityDaysAhead: 730,
          product: 'Commercial Loan', proposedRiskRating: '4-Satisfactory', interestRate: '8.5000',
          loanAmount: '3200000.00', commit: '3200000.00', principal: '0.00', available: '3200000.00',
        },
      ],
      borrowerExposure: [
        { borrowerNumber: 'CIS-92011', borrowerName: 'Tidewater Residential Group LLC', exposure: '3200000.00' },
      ],
      depositAccounts: [
        { accountType: 'non_interest_bearing', borrowerNumber: 'CIS-92011', accountNumber: '****3356', accountCategory: 'Commercial Operating', avgBalance: '154900.00' },
      ],
    },
  },

  {
    key: 'granary',
    status: 'Submitted',
    preparedBy: 'u.carter',
    relationshipManager: 'r.donnelly',
    submittedDaysAgo: 1,
    lar: {
      relationshipStatus: 'Existing Customer',
      originatingBank: 'Georgia Banking Company',
      lobBranch: 'Retail - SUGARLOAF',
      sponsor: 'The Granary Restaurant Group',
      businessTypeOccupation: 'Full-service restaurant group, four locations',
      tceRelationshipName: 'Granary Restaurant Group',
      tceRelationshipCode: 'TCE-113877',
      totalCreditExposureCurrent: '720000.00',
      totalCreditExposureProposed: '1450000.00',
      achExposureCurrent: '75000.00',
      achExposureProposed: '75000.00',
      servesAsAnnualReview: true,
      currentRiskRating: '4-Satisfactory',
      proposedRiskRating: '4-Satisfactory',
      additionalComments:
        'Request funds a fifth location. Existing four locations produced combined EBITDA '
        + 'of $812M for the trailing twelve months.',
      conditionsToClose: 'Executed lease for the new location; UCC-1 on all business assets.',
    },
    borrowers: [
      {
        borrowerName: 'Granary Restaurant Group LLC',
        annualRevenuePrior: '6240000.00',
        annualRevenue2yrPrior: '5890000.00',
        typeOfEntity: 'LLC',
        ofacAlert: 'No Match',
        consolidatedFs: 'Yes',
        loanNumber: '0041-884120',
      },
    ],
    guarantors: [
      { guarantorName: 'Helena Vasquez', guaranteeType: 'Unlimited', ofacAlert: 'No Match' },
    ],
    loans: [
      {
        loanNumber: '0041-884120',
        loanRequest: 'Increase',
        loanType: 'Term - P&I',
        loanDescription: 'Commercial & Industrial',
        totalLoanAmount: '1450000.00',
        currentRiskRating: '4-Satisfactory',
        proposedRiskRating: '4-Satisfactory',
        lessParticipation: '0.00',
        netLoanAmount: '1450000.00',
        sncSyndicationParticipation: 'No',
        loanPurpose: 'Leasehold improvements and equipment for a fifth restaurant location.',
        repaymentTerms: '120-month amortisation, monthly principal and interest.',
        termMaturity: '120 months',
        sourceRepaymentPrimary: 'Restaurant operating cash flow',
        sourceRepaymentSecondary: 'Guarantor support',
        interestReserve: 'No',
        interestRate: '7.9000',
        interestRateIndex: 'WSJ Prime',
        fixedOrFloating: 'Fixed',
        loanFees: '14500.00',
        spread: 'Fixed 7.90%',
        employeeOrRegO: 'None',
        purposeCode: 'Expansion',
        productType: 'Commercial Loan',
        keyFinancialMetric: 'Global DSC',
        keyFinancialMetricValue: '1.3800',
        hvcre: 'No',
        collateral: [
          {
            collateralTypePrimary: 'Equipment',
            collateralDescription: 'Commercial kitchen equipment and leasehold improvements, all locations',
            value: '1680000.00',
            valuationType: 'Estimate',
            cost: '1680000.00',
            proposedAdvanceRate: '0.7500',
            priorLiens: '0.00',
            netMarginValue: '1260000.00',
            netMarginCost: '1260000.00',
            valuationDaysAgo: 15,
          },
        ],
      },
    ],
    exceptions: [],
    amp: {
      lastAnnualReviewDaysAgo: 358,
      nextAnnualReviewDaysAhead: 7,
      facility1: 'Term loan — 0041-884120',
      guarantors: 'Helena Vasquez (unlimited)',
      entityType: 'LLC',
      fiscalYearEnd: '31 December',
      ampComment: 'Annual review falls due within the week; reporting is current.',
      ampRm: 'Maeve Donnelly',
      financialReporting: [
        {
          financial: 'Year-end Financials', forField: 'Granary Restaurant Group LLC', quality: 'B',
          frequency: 'Annually', days: '120', periodEnd: 'FYE',
          lastInFileDaysAgo: 118, nextOweDaysAhead: 247, nextDueDaysAhead: 247,
        },
        {
          financial: 'Personal Financials', forField: 'Helena Vasquez', quality: 'C',
          frequency: 'Annually', days: '90', periodEnd: 'Last in File',
          lastInFileDaysAgo: 141, nextOweDaysAhead: 224, nextDueDaysAhead: 224,
        },
      ],
      covenants: [
        { type: 'Coverage', ratio: 'Global DSC not less than 1.20x', defined: 'EBITDA less distributions / annual debt service', whenMeasured: 'Annually at FYE' },
      ],
    },
    res: {
      totalExposureCommit: '1450000.00',
      totalExposurePrincipal: '720000.00',
      loanExposure: [
        {
          borrowerNumber: 'CIS-89440', relationship: 'Borrower', tceCode: 'TCE-113877',
          borrowerName: 'Granary Restaurant Group LLC', loanNumber: '0041-884120',
          officer: 'Maeve Donnelly', originDaysAgo: 1096, maturityDaysAhead: 3650,
          product: 'Commercial Loan', proposedRiskRating: '4-Satisfactory', interestRate: '7.9000',
          loanAmount: '1450000.00', commit: '1450000.00', principal: '720000.00', available: '730000.00',
        },
      ],
      borrowerExposure: [
        { borrowerNumber: 'CIS-89440', borrowerName: 'Granary Restaurant Group LLC', exposure: '1450000.00' },
      ],
      depositAccounts: [
        { accountType: 'non_interest_bearing', borrowerNumber: 'CIS-89440', accountNumber: '****5518', accountCategory: 'Commercial Operating', avgBalance: '211300.00' },
        { accountType: 'interest_bearing', borrowerNumber: 'CIS-89440', accountNumber: '****6604', accountCategory: 'Money Market', avgBalance: '75000.00' },
      ],
    },
  },

  {
    key: 'northgate',
    status: 'Draft',
    preparedBy: 'u.carter',
    relationshipManager: 'r.patel',
    lar: {
      relationshipStatus: 'New Relationship',
      originatingBank: 'Georgia Primary Bank',
      lobBranch: 'Commercial',
      sponsor: 'Northgate Medical Partners',
      businessTypeOccupation: 'Medical office building — owner occupied',
      tceRelationshipName: 'Northgate Medical',
      totalCreditExposureCurrent: '0.00',
      totalCreditExposureProposed: '1950000.00',
      proposedRiskRating: '4-Satisfactory',
      additionalComments:
        'Draft in progress. Awaiting the appraisal and the 2026 interim financial statements '
        + 'before this goes to the relationship manager.',
    },
    borrowers: [
      {
        borrowerName: 'Northgate Medical Partners LLP',
        typeOfEntity: 'LLLP',
        ofacAlert: 'No Match',
      },
    ],
    guarantors: [],
    loans: [
      {
        loanNumber: '',
        loanRequest: 'New Loan',
        loanType: 'Term - P&I',
        loanDescription: 'Real Estate Secured: Commercial',
        totalLoanAmount: '1950000.00',
        proposedRiskRating: '4-Satisfactory',
        netLoanAmount: '1950000.00',
        loanPurpose: 'Acquisition of a 9,200 sq ft medical office building for owner occupancy.',
        termMaturity: '60 months',
        sourceRepaymentPrimary: 'Practice operating cash flow',
        interestReserve: 'No',
        fixedOrFloating: 'Floating',
        purposeCode: 'Acquisition',
        productType: 'Commercial Loan',
        collateral: [
          {
            collateralTypePrimary: 'Real Estate - Commercial',
            collateralDescription: '9,200 sq ft medical office, 1180 Northgate Parkway — appraisal pending',
            value: '0.00',
            valuationType: 'Estimate',
            priorLiens: '0.00',
          },
        ],
      },
    ],
    exceptions: [],
    amp: null,
    res: null,
  },
];

// ---------------------------------------------------------------- write

async function createDemoUsers(password) {
  const roles = await prisma.role.findMany();
  const roleByName = new Map(roles.map(r => [r.name, r.id]));

  const missing = [...new Set(DEMO_USERS.map(u => u.role))].filter(r => !roleByName.has(r));
  if (missing.length) {
    throw new Error(
      `These roles do not exist yet: ${missing.join(', ')}. Run the main seed first (npm run seed).`
    );
  }

  const byUsername = new Map();
  for (const u of DEMO_USERS) {
    const username = normalizeUsername(u.username);

    // Catch a bad random draw rather than writing an account nobody can use.
    const check = validatePassword(password, {
      username, firstName: u.firstName, lastName: u.lastName,
    });
    if (!check.valid) {
      throw new Error(`Generated password rejected for ${username}: ${check.errors.join(', ')}`);
    }

    const user = await prisma.user.upsert({
      where: { username },
      update: { passwordHash: await hashPassword(password), isActive: true, roleId: roleByName.get(u.role) },
      create: {
        username,
        firstName: u.firstName,
        lastName: u.lastName,
        email: null,
        passwordHash: await hashPassword(password),
        roleId: roleByName.get(u.role),
      },
    });
    byUsername.set(username, user);
  }
  return byUsername;
}

async function createRequest(def, users) {
  const preparer = users.get(def.preparedBy);
  const manager = users.get(def.relationshipManager);
  const sco = users.get('s.okafor');
  const der = users.get('d.nair');
  const lob = users.get('l.brooks');

  const signedRoles = SIGNED_BY_STATUS[def.status] || [];
  const nameFor = {
    'Underwriter': `${preparer.firstName} ${preparer.lastName}`,
    'Relationship Manager': `${manager.firstName} ${manager.lastName}`,
    'Line Of Business Leader': `${lob.firstName} ${lob.lastName}`,
    'Senior Credit Officer': `${sco.firstName} ${sco.lastName}`,
    'Director of Enterprise Risk': `${der.firstName} ${der.lastName}`,
    'Chief Risk/Credit Officer': null,
    'Other Approval Authority': null,
  };
  const userFor = {
    'Underwriter': preparer.id,
    'Relationship Manager': manager.id,
    'Line Of Business Leader': lob.id,
    'Senior Credit Officer': sco.id,
    'Director of Enterprise Risk': der.id,
  };

  return prisma.$transaction(async (tx) => {
    const refNo = await nextRefNo(tx);

    const lar = await tx.larRequest.create({
      data: {
        ...def.lar,
        refNo,
        status: def.status,
        preparedBy: `${preparer.firstName} ${preparer.lastName}`,
        preparedById: preparer.id,
        relationshipManagerId: manager.id,
        createdById: preparer.id,
        updatedById: preparer.id,
        submittedAt: def.submittedDaysAgo ? daysAgo(def.submittedDaysAgo) : null,
        approvedAt: def.approvedDaysAgo ? daysAgo(def.approvedDaysAgo) : null,

        borrowers: {
          create: def.borrowers.map((b, i) => ({ ...b, displayOrder: i })),
        },
        guarantors: {
          create: def.guarantors.map((g, i) => ({ ...g, displayOrder: i })),
        },
        signatures: {
          create: SIGNATURE_ROLES.map((roleTitle, i) => {
            const signed = signedRoles.includes(roleTitle);
            return {
              roleTitle,
              displayOrder: i,
              status: signed ? 'Approved' : 'Pending',
              typedName: signed ? nameFor[roleTitle] : null,
              userId: signed ? (userFor[roleTitle] ?? null) : null,
              signatureDate: signed
                ? daysAgo(Math.max(0, (def.submittedDaysAgo || 0) - i))
                : null,
            };
          }),
        },
      },
    });

    // Loans carry collateral and exceptions, and collateral needs both the loan
    // and the request, so these go in after the loan row exists.
    const loanByNumber = new Map();
    for (let i = 0; i < def.loans.length; i++) {
      const { collateral = [], ...loanData } = def.loans[i];
      const loan = await tx.loan.create({
        data: { ...loanData, larId: lar.id, displayOrder: i },
      });
      if (loanData.loanNumber) loanByNumber.set(loanData.loanNumber, loan.id);

      for (let c = 0; c < collateral.length; c++) {
        const { valuationDaysAgo, ...rest } = collateral[c];
        await tx.collateral.create({
          data: {
            ...rest,
            loanId: loan.id,
            larId: lar.id,
            displayOrder: c,
            valuationDate: valuationDaysAgo ? daysAgo(valuationDaysAgo) : null,
          },
        });
      }
    }

    for (let i = 0; i < (def.exceptions || []).length; i++) {
      const e = def.exceptions[i];
      await tx.creditException.create({
        data: {
          ...e,
          larId: lar.id,
          loanId: loanByNumber.get(e.loanNumber) ?? null,
          displayOrder: i,
        },
      });
    }

    if (def.amp) {
      const { financialReporting = [], covenants = [], ...amp } = def.amp;
      await tx.ampRecord.create({
        data: {
          larId: lar.id,
          lastAnnualReview: amp.lastAnnualReviewDaysAgo ? daysAgo(amp.lastAnnualReviewDaysAgo) : null,
          nextAnnualReview: amp.nextAnnualReviewDaysAhead ? daysAhead(amp.nextAnnualReviewDaysAhead) : null,
          achApprovalDate: amp.achApprovalDaysAgo ? daysAgo(amp.achApprovalDaysAgo) : null,
          achMaturityDate: amp.achMaturityDaysAhead ? daysAhead(amp.achMaturityDaysAhead) : null,
          ampDate: amp.ampDateDaysAgo ? daysAgo(amp.ampDateDaysAgo) : null,
          facility1: amp.facility1 ?? null,
          facility2: amp.facility2 ?? null,
          facility3: amp.facility3 ?? null,
          facility4: amp.facility4 ?? null,
          guarantors: amp.guarantors ?? null,
          closingRequirements: amp.closingRequirements ?? null,
          entityType: amp.entityType ?? null,
          fiscalYearEnd: amp.fiscalYearEnd ?? null,
          ampComment: amp.ampComment ?? null,
          ampRm: amp.ampRm ?? null,
          financialReporting: {
            create: financialReporting.map((f, i) => ({
              financial: f.financial, forField: f.forField, quality: f.quality,
              frequency: f.frequency, days: f.days, periodEnd: f.periodEnd,
              additionalComment: f.additionalComment ?? null,
              lastInFile: f.lastInFileDaysAgo ? daysAgo(f.lastInFileDaysAgo) : null,
              nextOweDate: f.nextOweDaysAhead ? daysAhead(f.nextOweDaysAhead) : null,
              nextDueDate: f.nextDueDaysAhead ? daysAhead(f.nextDueDaysAhead) : null,
              displayOrder: i,
            })),
          },
          covenants: { create: covenants.map((c, i) => ({ ...c, displayOrder: i })) },
        },
      });
    }

    if (def.res) {
      const { loanExposure = [], borrowerExposure = [], depositAccounts = [], ...res } = def.res;
      await tx.resRecord.create({
        data: {
          larId: lar.id,
          totalExposureCommit: res.totalExposureCommit,
          totalExposurePrincipal: res.totalExposurePrincipal,
          loanExposure: {
            create: loanExposure.map((l, i) => {
              const { originDaysAgo, maturityDaysAhead, ...rest } = l;
              return {
                ...rest,
                originDate: originDaysAgo ? daysAgo(originDaysAgo) : null,
                maturityDate: maturityDaysAhead ? daysAhead(maturityDaysAhead) : null,
                displayOrder: i,
              };
            }),
          },
          borrowerExposure: { create: borrowerExposure.map((b, i) => ({ ...b, displayOrder: i })) },
          depositAccounts: { create: depositAccounts.map((d, i) => ({ ...d, displayOrder: i })) },
        },
      });
    }

    if (def.iaf) {
      const { summaryItems = [], ...iaf } = def.iaf;
      await tx.iafRecord.create({
        data: {
          larId: lar.id,
          createdById: preparer.id,
          sponsor: iaf.sponsor, address: iaf.address, lobBranch: iaf.lobBranch,
          currentRiskRating: iaf.currentRiskRating, proposedRiskRating: iaf.proposedRiskRating,
          rm: iaf.rm, justification: iaf.justification, approvalRm: iaf.approvalRm,
          status: iaf.status,
          iafDate: iaf.iafDaysAgo ? daysAgo(iaf.iafDaysAgo) : null,
          originalLarDate: iaf.originalLarDaysAgo ? daysAgo(iaf.originalLarDaysAgo) : null,
          originalLarApprovalDate: iaf.originalLarApprovalDaysAgo ? daysAgo(iaf.originalLarApprovalDaysAgo) : null,
          summaryItems: { create: summaryItems.map((s, i) => ({ ...s, displayOrder: i })) },
        },
      });
    }

    // A trail matching the signatures above, so the history panel is not empty.
    if (def.status !== 'Draft') {
      const trail = [
        { action: 'Submit', fromStatus: 'Draft', toStatus: 'Submitted', approverId: preparer.id, approverRole: 'Underwriter', comments: 'Submitted for relationship manager review.' },
      ];
      if (['Pending SCO', 'Pending Final', 'Approved'].includes(def.status)) {
        trail.push({ action: 'Approve', fromStatus: 'Submitted', toStatus: 'Pending SCO', approverId: manager.id, approverRole: 'Relationship Manager', comments: 'Terms and structure confirmed.' });
      }
      if (['Pending Final', 'Approved'].includes(def.status)) {
        trail.push({ action: 'Approve', fromStatus: 'Pending SCO', toStatus: 'Pending Final', approverId: sco.id, approverRole: 'Senior Credit Officer', comments: 'Credit analysis reviewed; exceptions noted and accepted.' });
      }
      if (def.status === 'Approved') {
        trail.push({ action: 'Approve', fromStatus: 'Pending Final', toStatus: 'Approved', approverId: der.id, approverRole: 'Director of Enterprise Risk', comments: 'Approved as presented.' });
      }

      const span = def.submittedDaysAgo || trail.length;
      for (let i = 0; i < trail.length; i++) {
        await tx.approvalLog.create({
          data: {
            ...trail[i],
            larId: lar.id,
            createdAt: daysAgo(Math.max(0, span - i * Math.ceil(span / trail.length))),
          },
        });
      }
    }

    // Tell whoever the request is now sitting with.
    const waitingRoles = WAITING_ON[def.status];
    if (waitingRoles) {
      const recipients = await tx.user.findMany({
        where: { isActive: true, role: { name: { in: waitingRoles } } },
        select: { id: true },
      });
      for (const r of recipients) {
        await tx.notification.create({
          data: {
            userId: r.id,
            larId: lar.id,
            title: `${refNo} is awaiting your approval`,
            message: `${def.lar.sponsor} — ${def.status}`,
            type: 'approval_required',
            isRead: false,
            createdAt: daysAgo(def.submittedDaysAgo || 0),
          },
        });
      }
    }

    return refNo;
  }, { timeout: 30000 });
}

async function removeDemoData(usernames) {
  const demoUsers = await prisma.user.findMany({
    where: { username: { in: usernames } },
    select: { id: true },
  });
  if (!demoUsers.length) return 0;

  const ids = demoUsers.map(u => u.id);

  // Only requests the demo accounts created. Child rows cascade, except
  // notifications, which have no cascade on the request.
  const lars = await prisma.larRequest.findMany({
    where: { createdById: { in: ids } },
    select: { id: true },
  });
  const larIds = lars.map(l => l.id);

  if (larIds.length) {
    await prisma.notification.deleteMany({ where: { larId: { in: larIds } } });
    await prisma.larRequest.deleteMany({ where: { id: { in: larIds } } });
  }
  await prisma.notification.deleteMany({ where: { userId: { in: ids } } });

  return larIds.length;
}

async function main() {
  const usernames = DEMO_USERS.map(u => normalizeUsername(u.username));

  if (RESET) {
    console.log('Removing previous demo data…');
    const removed = await removeDemoData(usernames);
    console.log(`  ${removed} demo request(s) removed.`);
  } else {
    const existing = await prisma.larRequest.count({
      where: { createdBy: { username: { in: usernames } } },
    });
    if (existing > 0) {
      console.log(
        `There are already ${existing} demo request(s) in this database.\n`
        + 'Re-run with --reset to replace them, or leave them as they are.'
      );
      return;
    }
  }

  const password = process.env.DEMO_PASSWORD || randomPassword();
  const generated = !process.env.DEMO_PASSWORD;

  console.log('Creating demo users…');
  const users = await createDemoUsers(password);

  console.log('Creating demo requests…');
  const created = [];
  for (const def of REQUESTS) {
    created.push(`${await createRequest(def, users)} — ${def.lar.sponsor} (${def.status})`);
  }

  console.log('\nDemo data ready.\n');
  for (const line of created) console.log(`  ${line}`);

  console.log('\nDemo accounts:\n');
  for (const u of DEMO_USERS) {
    console.log(`  ${normalizeUsername(u.username).padEnd(12)} ${u.role}`);
  }
  console.log(`\n  Password for all of the above: ${password}`);
  if (generated) {
    console.log('  (generated just now — it is not stored anywhere, so copy it before closing this)');
  }
  console.log('\n  The admin account is untouched. Sign in as a demo user to see the');
  console.log('  approval buttons, which only appear for the role a request is waiting on.\n');
}

main()
  .catch((err) => {
    console.error('Demo seed failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
