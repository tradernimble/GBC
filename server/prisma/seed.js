const { PrismaClient } = require('@prisma/client');
const {
  hashPassword, normalizeUsername, validatePassword, generatePassword,
} = require('../src/utils/credentials');

const prisma = new PrismaClient();

const ROLES = [
  { name: 'Admin', description: 'System administrator', permissions: ['all'] },
  { name: 'Underwriter', description: 'Prepares loan approval requests', permissions: ['lar:create', 'lar:edit', 'lar:view'] },
  { name: 'Relationship Manager', description: 'Manages client relationships', permissions: ['lar:create', 'lar:edit', 'lar:view', 'lar:approve_rm'] },
  { name: 'Line Of Business Leader', description: 'Business line leader', permissions: ['lar:view', 'lar:approve_lob'] },
  { name: 'Senior Credit Officer', description: 'Senior credit approver', permissions: ['lar:view', 'lar:approve_sco'] },
  { name: 'Director of Enterprise Risk', description: 'Enterprise risk director', permissions: ['lar:view', 'lar:approve_der'] },
  { name: 'Chief Risk Officer', description: 'Chief risk / credit officer', permissions: ['lar:view', 'lar:approve_cro'] },
];

const DROPDOWNS = {
  RelationshipStatus: ['New Relationship', 'Existing Relationship, New Customer', 'Existing Customer'],
  OriginatingBank: ['Georgia Primary Bank', 'Georgia Banking Company', 'Tandem Bank'],
  EntityType: ['Corporation', 'LLC', 'LP', 'LLLP', 'Partnership', 'Sole Proprietor', 'Trust', 'Individual'],
  OFACAlert: ['Match', 'No Match', 'N/A - Non-Record'],
  GuaranteeType: ['Unlimited', 'Limited', 'Specific'],
  LoanRequest: ['New Loan', 'Renewal', 'Modification', 'Increase'],
  LoanType: ['Term - Interest Only', 'Term - P&I', 'Revolving Line of Credit', 'Letter of Credit', 'Construction'],
  RiskRating: ['1-Exceptional', '2-Strong', '3-Good', '4-Satisfactory', '5-Watch', '6-Spec Mention', '7-Substandard', '8-Doubtful', '9-Loss'],
  ValuationType: ['Appraised Value As Is', 'Book Value', 'Cost', 'Estimate', 'Market Value'],
  CollateralType: ['Automobile', 'Aircraft', 'Assignment of Lease', 'Bonds-Corporate', 'Cash/CD', 'Equipment', 'Inventory', 'Real Estate - Commercial', 'Real Estate - Residential'],
  ExceptionName: ['B01-LTV Margining', 'B02-Collateral', 'B03-Financial Reporting', 'B04-Maturity', 'B05-Guarantor'],
  ExceptionAction: ['Add', 'Maintain', 'Remove'],
  FixedOrFloating: ['Fixed', 'Floating'],
  InterestReserve: ['Yes - Bank Funded', 'Yes - Borrower Funded', 'No'],
  LOBBranch: ['Retail - BUCKHEAD FINANCIAL CNTR', 'Retail - SUGARLOAF', 'Commercial', 'Community & Small Business Banking'],
  SNCParticipation: ['Yes', 'No'],
  KeyFinancialMetric: ['NOI Actual', 'Standalone DSC', 'Global DSC'],
  EmployeeRegO: ['Employee', 'Reg O', 'Non-Bank Executive', 'None'],
  LoanDescription: ['Real Estate Secured: 1-4 Family Construction', 'Real Estate Secured: Commercial', 'Commercial & Industrial', 'Consumer'],
  NOISource: ['CPA Prepared', 'Company Prepared', 'Rent Roll'],
  AMPFinancialType: ['Interim Financials', 'Year-end Financials', 'Corporate Tax Returns', 'Personal Financials', 'Personal Tax Returns', 'Borrowing Base Certificate', 'AR Aging Report', 'Inventory Report', 'Compliance Certificate', 'Rent Roll', 'Contingent Debt Schedule', 'Other'],
  AMPFrequency: ['Monthly', 'Quarterly', 'Semi-Annually', 'Annually'],
  AMPQuality: ['A', 'B', 'C', 'G'],
  AMPPeriodEnd: ['FQE', 'FYE', 'Days of Filing', 'Last in File'],
  CovenantType: ['Leverage', 'Coverage', 'Liquidity', 'Other'],
  ProductType: ['Commercial Loan', 'Consumer Loan', 'Mortgage', 'Line of Credit'],
  PurposeCode: ['Debt Restructuring', 'Working Capital', 'Acquisition', 'Expansion', 'Refinance'],
  // Starter values taken from the legacy screens; maintain them in Settings.
  CallReportType: ['1A1-RE: 1-4 Family Construction', '1A2-RE: Other Construction & Land', '4A-Commercial & Industrial'],
  ConcentrationCode: ['Automotive Repair (44)'],
  NAICS: ['111140-Wheat Farming'],
  EnvQuestion: ['Que-1'],
  BankVendor: ['Appraiser', 'No'],
  InterestRateIndex: ['Available Floating Rate', 'Prime', 'SOFR'],
  ClosingRequirement: ['Executed Loan Documents', 'Proof of Insurance', 'Title Policy', 'Appraisal Received', 'Entity Documents'],
};

const TENANT_CONFIG = [
  { key: 'app_name', value: 'Loan Approval Request', description: 'Application title shown in the header' },
  { key: 'app_subtitle', value: 'TCE > $500,000', description: 'Subtitle under the application title' },
  { key: 'bank_name', value: 'Your Bank Name', description: 'Bank name shown beside the logo' },
  { key: 'logo_url', value: '', description: 'URL or path to the bank logo' },
  { key: 'primary_color', value: '#1565C0', description: 'Primary brand colour' },
  { key: 'secondary_color', value: '#0D47A1', description: 'Secondary brand colour' },
  { key: 'accent_color', value: '#42A5F5', description: 'Accent colour' },
  { key: 'header_bg_color', value: '#1565C0', description: 'Header background' },
  { key: 'header_text_color', value: '#FFFFFF', description: 'Header text' },
  { key: 'sidebar_bg_color', value: '#1E3A5F', description: 'Sidebar background' },
  { key: 'sidebar_text_color', value: '#FFFFFF', description: 'Sidebar text' },
  { key: 'sidebar_active_color', value: '#16A085', description: 'Active sidebar sub-item' },
  { key: 'font_family', value: 'Inter, Arial, sans-serif', description: 'Application font stack' },
  { key: 'currency_symbol', value: '$', description: 'Currency symbol' },
  { key: 'currency_code', value: 'USD', description: 'ISO currency code' },
  { key: 'tce_threshold', value: '500000', description: 'TCE threshold requiring a LAR' },
  {
    key: 'description_text',
    value: 'Loan Approval Report (LAR) for loan requests with TCE > $500,000. For multiple loan requests for the same borrower, this form can be expanded to accommodate them. A Relationship Exposure Summary (RES) and Account Monitoring Plan (AMP) are expected to be completed and submitted along with this form.',
    description: 'Description banner under the header',
  },
];

async function main() {
  console.log('Seeding roles…');
  for (const role of ROLES) {
    await prisma.role.upsert({
      where: { name: role.name },
      update: { description: role.description, permissions: role.permissions },
      create: role,
    });
  }

  console.log('Seeding admin user…');
  const adminRole = await prisma.role.findUnique({ where: { name: 'Admin' } });
  const adminUsername = normalizeUsername(process.env.SEED_ADMIN_USERNAME || 'admin');
  const existingAdmin = await prisma.user.findUnique({ where: { username: adminUsername } });

  if (existingAdmin) {
    // The seed runs on every start. An admin that already exists keeps its
    // password: this only ever opens the door on a blank install.
    console.log(`  Admin "${adminUsername}" already exists; left unchanged.`);
  } else {
    // Without SEED_ADMIN_PASSWORD a random password is generated and shown
    // once. There is no built-in default: this source goes to every bank, so
    // a fixed password would be the same known way in on every install that
    // forgot to set one.
    const supplied = process.env.SEED_ADMIN_PASSWORD;
    const adminPassword = supplied || generatePassword();

    const check = validatePassword(adminPassword, { username: adminUsername });
    if (!check.valid) {
      throw new Error(
        `SEED_ADMIN_PASSWORD does not meet the password policy: ${check.errors.join(', ')}`
      );
    }

    await prisma.user.create({
      data: {
        firstName: 'System',
        lastName: 'Admin',
        username: adminUsername,
        email: process.env.SEED_ADMIN_EMAIL || null,
        passwordHash: await hashPassword(adminPassword),
        roleId: adminRole.id,
      },
    });

    if (!supplied) {
      console.warn(
        '\n  ┌──────────────────────────────────────────────────────────────\n' +
        `  │ Admin "${adminUsername}" created with a generated password:\n` +
        '  │\n' +
        `  │     ${adminPassword}\n` +
        '  │\n' +
        '  │ It is shown this once and is not stored anywhere readable.\n' +
        '  │ Sign in and change it now.\n' +
        '  └──────────────────────────────────────────────────────────────\n'
      );
    }
  }

  console.log('Seeding dropdown reference lists…');
  for (const [listName, values] of Object.entries(DROPDOWNS)) {
    for (let i = 0; i < values.length; i++) {
      await prisma.dropdownList.upsert({
        where: { listName_value: { listName, value: values[i] } },
        update: { displayOrder: i },
        create: { listName, value: values[i], displayOrder: i },
      });
    }
  }

  console.log('Seeding tenant configuration…');
  for (const entry of TENANT_CONFIG) {
    await prisma.tenantConfig.upsert({
      where: { key: entry.key },
      update: { description: entry.description },
      create: entry,
    });
  }

  console.log('Seeding complete.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
