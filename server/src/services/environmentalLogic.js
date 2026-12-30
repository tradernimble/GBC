// The seven-rule environmental due diligence table, shown to users on the
// Loan Code Worksheet and applied here to derive the guidance.
const ENV_REFERENCE = [
  'New loan / renewal w/ new money, secured by real estate AND (env-sensitive NAICS OR borrower sells/dispenses fuel)',
  'New loan / renewal w/ new money \u2265 $2,000,000 secured by real estate \u2192 Phase I + Third Party Environmental Review.',
  'New loan / renewal w/ new money < $2,000,000 secured by real estate \u2192 Environmental Questionnaire + VERACheck SCRR.',
  'Real-estate-secured renewal with no new money \u2192 Refer to Loan Procedures.',
  'Non-RE-secured loan, non-env-sensitive NAICS, no concerns \u2192 No environmental due diligence required.',
  'Non-RE-secured loan, env-sensitive NAICS, borrower TCE \u2264 $1,000,000, no concerns \u2192 No environmental due diligence required.',
  'Non-RE-secured loan, env-sensitive NAICS, borrower TCE > $1,000,000 \u2192 Environmental Questionnaire.',
];

const isYes = (v) => v === true || String(v).trim().toLowerCase() === 'yes';

// Users type amounts like "$2,000,000" — strip anything that is not numeric.
const amount = (v) => {
  const n = parseFloat(String(v ?? '').replace(/[^0-9.-]/g, ''));
  return Number.isNaN(n) ? 0 : n;
};

function deriveEnvironmentalGuidance(d = {}) {
  if (isYes(d.is_sba_loan)) {
    return { rule: 'SBA', guidance: 'Refer to SBA Procedures.' };
  }
  if (isYes(d.env_exemption_applies)) {
    return { rule: 'Exempt', guidance: 'An environmental exemption applies; no further due diligence required.' };
  }

  // An unanswered question is not a "No": say nothing until the answers that
  // decide the rule have been given.
  const prompt = { rule: null, guidance: 'Answer the questions above to determine the applicable guidance.' };
  if (!d.secured_real_estate) return prompt;

  const securedRE = isYes(d.secured_real_estate);
  if (!securedRE && !d.env_sensitive_naics) return prompt;
  if (!securedRE && isYes(d.env_sensitive_naics) && !String(d.borrower_tce ?? '').trim()) return prompt;

  const newMoney = isYes(d.new_loan_or_renewal);
  const noNewMoney = isYes(d.existing_loan_no_new_money);
  const envSensitive = isYes(d.env_sensitive_naics);
  const fuel = isYes(d.fuel_dispenser);
  const loanSize = amount(d.loan_size);
  const tce = amount(d.borrower_tce);

  if (securedRE && newMoney && (envSensitive || fuel)) {
    return { rule: 1, guidance: 'Phase I and Third Party Environmental Review.' };
  }
  if (securedRE && newMoney && loanSize >= 2000000) {
    return { rule: 2, guidance: 'Phase I + Third Party Environmental Review.' };
  }
  if (securedRE && newMoney && loanSize > 0 && loanSize < 2000000) {
    return { rule: 3, guidance: 'Environmental Questionnaire + VERACheck SCRR.' };
  }
  if (securedRE && noNewMoney) {
    return { rule: 4, guidance: 'Refer to Loan Procedures.' };
  }
  if (!securedRE && !envSensitive) {
    return { rule: 5, guidance: 'No environmental due diligence required.' };
  }
  if (!securedRE && envSensitive && tce <= 1000000) {
    return { rule: 6, guidance: 'No environmental due diligence required.' };
  }
  if (!securedRE && envSensitive && tce > 1000000) {
    return { rule: 7, guidance: 'Environmental Questionnaire.' };
  }

  return prompt;
}

module.exports = { deriveEnvironmentalGuidance, ENV_REFERENCE };
