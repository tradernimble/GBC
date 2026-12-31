// Readable names for the dropdown lists, shown in Settings → Dropdown Master.
// The key is the list's internal name (stored in the database and used by the
// forms); the label says where the list appears, "Page › Field", so an admin
// can find the one to change. A list created in Settings that is not here
// shows under its own name.
export const DROPDOWN_LABELS = {
  RelationshipStatus: 'LAR Sect1 › Relationship Status',
  OriginatingBank: 'LAR Sect1 › Originating Bank',
  LOBBranch: 'LAR Sect1 › LOB Branch',
  EntityType: 'LAR Sect1 Borrowers / AMP › Entity Type',
  OFACAlert: 'LAR Sect1 Borrowers & Guarantors › OFAC Alert',
  GuaranteeType: 'LAR Sect1 Guarantors › Guarantee Type',

  LoanRequest: 'Loan Summary › Loan Request',
  LoanType: 'Loan Summary › Loan Type',
  LoanDescription: 'Loan Summary › Loan Description',
  RiskRating: 'Loan Summary / IAF › Risk Rating (Current & Proposed)',
  SNCParticipation: 'Loan Summary › SNC / Syndication / Participation',
  InterestReserve: 'Loan Summary › Interest Reserve',
  InterestRateIndex: 'Loan Summary › Index',
  FixedOrFloating: 'Loan Summary › Fixed or Floating',
  EmployeeRegO: 'Loan Summary › Employee / Reg O',
  BankVendor: 'Loan Summary › Bank Vendor',
  BEFD: 'Loan Summary / IAF › BEFD Borrower',
  PurposeCode: 'Loan Summary › Purpose Code',
  CollateralType: 'Loan Summary / AMP › Collateral Type',
  ValuationType: 'Loan Summary Collateral › Valuation Type',
  KeyFinancialMetric: 'Loan Summary › Key Financial Metrics',
  NOISource: 'Loan Summary › NOI Source',
  ProductType: 'Loan Summary › Product Type',
  CallReportType: 'Loan Summary › Call Report Type',
  ConcentrationCode: 'Loan Summary › Concentration Code',
  NAICS: 'Loan Summary › NAICS',
  EnvQuestion: 'Loan Summary › Env Question',
  ExceptionName: 'Loan Summary Exceptions › Exception Name',
  ExceptionAction: 'Loan Summary Exceptions › Action',

  AMPFinancialType: 'AMP Reporting › Financial',
  AMPFor: 'AMP Reporting › For',
  AMPQuality: 'AMP Reporting › Quality',
  AMPFrequency: 'AMP Reporting › Frequency',
  AMPDays: 'AMP Reporting › Days',
  AMPPeriodEnd: 'AMP Reporting › Period End',
  CovenantType: 'AMP Covenants › Type',
  ClosingRequirement: 'AMP › Closing Requirements',
};

export const dropdownLabel = (listName) => DROPDOWN_LABELS[listName] || listName;
