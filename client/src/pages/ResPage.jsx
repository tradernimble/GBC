import { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '../components/layout/Layout';
import Section from '../components/common/Section';
import RepeatableTable from '../components/common/RepeatableTable';
import { RowField } from '../components/common/Field';
import { Spinner, Alert } from '../components/common/Misc';
import { resApi, larApi } from '../services/api';
import { useConfig } from '../context/ConfigContext';
import { formatCurrency, sum } from '../utils/format';
import { exportGenericToPdf } from '../utils/pdf';

const EXPOSURE_COLUMNS = [
  { key: 'borrower_number', label: 'Borrower #', type: 'text' },
  { key: 'relationship', label: 'Relationship', type: 'text' },
  { key: 'tce_code', label: 'TCE Code', type: 'text' },
  { key: 'borrower_name', label: 'Borrower', type: 'text' },
  { key: 'loan_number', label: 'Loan Number', type: 'text' },
  { key: 'officer', label: 'Officer', type: 'text' },
  { key: 'origin_date', label: 'Origin Date', type: 'date' },
  { key: 'maturity_date', label: 'Maturity Date', type: 'date' },
  { key: 'product', label: 'Product', type: 'text' },
  { key: 'proposed_risk_rating', label: 'Proposed Risk Rating', type: 'text' },
  { key: 'interest_rate', label: 'Interest Rate', type: 'number' },
  { key: 'gbc_loan_amount', label: 'Loan Amount', type: 'currency' },
  { key: 'gbc_commit', label: 'Commit', type: 'currency' },
  { key: 'gbc_principal', label: 'Principal', type: 'currency' },
  { key: 'gbc_available', label: 'Available', type: 'currency' },
  { key: 'set_tce_code', label: 'Set TCE Code', type: 'text' },
  { key: 'set_tce_relation', label: 'Set TCE Relation', type: 'text' },
];

const DEPOSIT_COLUMNS = [
  { key: 'borrower_number', label: 'Borrower #', type: 'text', placeholder: 'Enter text' },
  { key: 'account_number', label: 'Account #', type: 'text', placeholder: 'Enter text' },
  { key: 'account_category', label: 'Account Type', type: 'text', placeholder: 'Enter text' },
  { key: 'avg_balance', label: 'Avg Balance', type: 'currency' },
];

export default function ResPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { config } = useConfig();

  const [loanExposure, setLoanExposure] = useState([]);
  const [interestBearing, setInterestBearing] = useState([]);
  const [nonInterestBearing, setNonInterestBearing] = useState([]);
  const [refNo, setRefNo] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const cur = config.currency_symbol || '$';

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [resRes, larRes] = await Promise.all([resApi.get(id), larApi.get(id)]);
      setLoanExposure(resRes.data.loanExposure);
      setInterestBearing(resRes.data.interestBearing.length ? resRes.data.interestBearing : [{}]);
      setNonInterestBearing(resRes.data.nonInterestBearing.length ? resRes.data.nonInterestBearing : [{}]);
      setRefNo(larRes.data.ref_no);
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to load the RES');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // Borrower exposure derives from the GBC Commit on each borrower's rows.
  const borrowerExposure = useMemo(() => {
    const byBorrower = new Map();
    for (const row of loanExposure) {
      const key = `${row.borrower_number}|${row.borrower_name}`;
      const current = byBorrower.get(key) || {
        borrower_number: row.borrower_number,
        borrower_name: row.borrower_name,
        exposure: 0,
      };
      current.exposure += parseFloat(row.gbc_commit) || 0;
      byBorrower.set(key, current);
    }
    return Array.from(byBorrower.values());
  }, [loanExposure]);

  const totalCommit = sum(loanExposure, 'gbc_commit');
  const totalPrincipal = sum(loanExposure, 'gbc_principal');
  const interestTotal = sum(interestBearing, 'avg_balance');
  const nonInterestTotal = sum(nonInterestBearing, 'avg_balance');

  const populate = async () => {
    setError('');
    try {
      const { data } = await resApi.populate(id);
      setLoanExposure(data.loanExposure);
      setSuccess('Populated from LAR Section 1. Review and complete the remaining columns.');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to populate');
    }
  };

  const save = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await resApi.save(id, { loanExposure, borrowerExposure, interestBearing, nonInterestBearing });
      setSuccess('RES saved.');
      await load();
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to save');
    } finally {
      setSaving(false);
    }
  };

  const downloadPdf = () => {
    exportGenericToPdf({
      title: `Relationship Exposure Summary (${refNo})`,
      config,
      sections: [
        { title: 'Loan / Relationship Exposure', table: {
          head: ['Borrower #', 'Borrower', 'Loan #', 'Officer', 'Product', 'Rate', 'Loan Amount', 'Commit', 'Principal'],
          body: loanExposure.map(r => [
            r.borrower_number || '', r.borrower_name || '', r.loan_number || '', r.officer || '',
            r.product || '', r.interest_rate || '',
            formatCurrency(r.gbc_loan_amount, cur), formatCurrency(r.gbc_commit, cur),
            formatCurrency(r.gbc_principal, cur),
          ]),
        }},
        { title: 'Totals', rows: [
          ['Total Exposure Commit', formatCurrency(totalCommit, cur)],
          ['Total Exposure Principal Bal', formatCurrency(totalPrincipal, cur)],
        ]},
        { title: 'Borrower Exposure', table: {
          head: ['Borrower #', 'Borrower Name', 'Exposure'],
          body: borrowerExposure.map(b => [b.borrower_number || '', b.borrower_name || '', formatCurrency(b.exposure, cur)]),
        }},
        { title: 'Interest-Bearing Deposits', table: {
          head: ['Borrower #', 'Account #', 'Account Type', 'Avg Balance'],
          body: [...interestBearing.map(a => [a.borrower_number || '', a.account_number || '',
            a.account_category || '', formatCurrency(a.avg_balance, cur)]),
            ['', '', 'Total', formatCurrency(interestTotal, cur)]],
        }},
        { title: 'Non-Interest-Bearing Deposits', table: {
          head: ['Borrower #', 'Account #', 'Account Type', 'Avg Balance'],
          body: [...nonInterestBearing.map(a => [a.borrower_number || '', a.account_number || '',
            a.account_category || '', formatCurrency(a.avg_balance, cur)]),
            ['', '', 'Total', formatCurrency(nonInterestTotal, cur)]],
        }},
      ],
    });
  };

  if (loading) return <Layout><Spinner /></Layout>;

  return (
    <Layout title={`Relationship Exposure Summary (${refNo})`}>
      <Alert type="error" onClose={() => setError('')}>{error}</Alert>
      <Alert type="success" onClose={() => setSuccess('')}>{success}</Alert>

      <Section
        title="Loan / Relationship Exposure"
        align="left"
        actions={<button type="button" className="btn btn--sm" onClick={populate}>Populate</button>}
      >
        <RepeatableTable
          columns={EXPOSURE_COLUMNS}
          rows={loanExposure}
          onChange={setLoanExposure}
          minRows={0}
          showAddButton={loanExposure.length === 0}
          addLabel="Add Exposure Row"
        />
        <div className="form-grid form-grid--2" style={{ gap: 0, marginTop: 12 }}>
          <RowField label="Total Exposure Commit">
            <input value={formatCurrency(totalCommit, cur)} readOnly disabled />
          </RowField>
          <RowField label="Total Exposure Principal Bal">
            <input value={formatCurrency(totalPrincipal, cur)} readOnly disabled />
          </RowField>
        </div>
      </Section>

      <Section title="Relationship Exposure" solid>
        <table className="data-table">
          <thead>
            <tr><th>Borrower #</th><th>Borrower Name</th><th>Exposure</th></tr>
          </thead>
          <tbody>
            {borrowerExposure.length === 0 && (
              <tr><td colSpan={3} className="text-center muted">Populate the exposure table above to derive borrower exposure.</td></tr>
            )}
            {borrowerExposure.map((b, i) => (
              <tr key={i}>
                <td>{b.borrower_number}</td>
                <td>{b.borrower_name}</td>
                <td>{formatCurrency(b.exposure, cur)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <div className="form-grid form-grid--2">
        <Section title="Interest-Bearing" align="left">
          <RepeatableTable columns={DEPOSIT_COLUMNS} rows={interestBearing} onChange={setInterestBearing} minRows={1} />
          <div className="row-field" style={{ marginTop: 10 }}>
            <div className="row-field__label">Interest-Bearing Total</div>
            <div className="row-field__value"><input value={formatCurrency(interestTotal, cur)} readOnly disabled /></div>
          </div>
        </Section>

        <Section title="Non-Interest-Bearing" align="left">
          <RepeatableTable columns={DEPOSIT_COLUMNS} rows={nonInterestBearing} onChange={setNonInterestBearing} minRows={1} />
          <div className="row-field" style={{ marginTop: 10 }}>
            <div className="row-field__label">Non-Interest-Bearing Total</div>
            <div className="row-field__value"><input value={formatCurrency(nonInterestTotal, cur)} readOnly disabled /></div>
          </div>
        </Section>
      </div>

      <div className="btn-bar">
        <button type="button" className="btn btn--secondary" onClick={downloadPdf}>PDF</button>
        <button type="button" className="btn btn--ghost" onClick={() => navigate(`/lar/${id}/amp`)}>Prev</button>
        <button type="button" className="btn" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn" onClick={() => navigate(`/lar/${id}/iaf`)}>Next</button>
      </div>
    </Layout>
  );
}
