import { useEffect, useState, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import Layout from '../components/layout/Layout';
import { larApi } from '../services/api';
import { Spinner, StatusPill, Alert } from '../components/common/Misc';
import { useConfig } from '../context/ConfigContext';

const PAGE_SIZE = 10;

export default function Dashboard() {
  const navigate = useNavigate();
  const { config } = useConfig();

  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await larApi.list({ page, limit: PAGE_SIZE, search, status });
      setRows(data.data);
      setTotal(data.total);
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to load requests');
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => { load(); }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const createNew = async () => {
    try {
      const { data } = await larApi.create({ status: 'Draft' });
      navigate(`/lar/${data.id}`);
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to create request');
    }
  };

  return (
    <Layout showDescription>
      <Alert type="error" onClose={() => setError('')}>{error}</Alert>

      <div className="flex-between" style={{ marginBottom: 12 }}>
        <div className="flex gap-2">
          <input
            placeholder="Search ref no, preparer, bank…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            style={{ padding: '7px 10px', border: '1px solid var(--field-border)', borderRadius: 4, minWidth: 260 }}
          />
          <select
            value={status}
            onChange={(e) => { setStatus(e.target.value); setPage(1); }}
            style={{ padding: '7px 30px 7px 10px', border: '1px solid var(--field-border)', borderRadius: 4 }}
          >
            <option value="">All statuses</option>
            <option value="Draft">Draft</option>
            <option value="Submitted">Submitted</option>
            <option value="Pending SCO">Pending SCO</option>
            <option value="Pending Final">Pending Final</option>
            <option value="Approved">Approved</option>
            <option value="Returned">Returned</option>
          </select>
        </div>
        <button type="button" className="btn" onClick={createNew}>Add New</button>
      </div>

      {loading ? <Spinner /> : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ref. No</th>
                  <th>Relationship Status</th>
                  <th>Relationship Manager</th>
                  <th>Prepared By</th>
                  <th>Sponsor</th>
                  <th>Originating Bank</th>
                  <th>LOB Branch</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr><td colSpan={8} className="text-center muted" style={{ padding: 32 }}>
                    No loan approval requests found.
                  </td></tr>
                )}
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td><Link to={`/lar/${row.id}`}>{row.ref_no}</Link></td>
                    <td>{row.relationship_status}</td>
                    <td>{row.relationship_manager}</td>
                    <td>{row.prepared_by}</td>
                    <td>{row.sponsor}</td>
                    <td>{row.originating_bank}</td>
                    <td>{row.lob_branch}</td>
                    <td><StatusPill status={row.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex-between" style={{ marginTop: 14 }}>
            <div className="pagination">
              <button className="btn btn--sm" onClick={() => setPage(1)} disabled={page === 1}>|&lt;&lt;</button>
              <button className="btn btn--sm" onClick={() => setPage(p => p - 1)} disabled={page === 1}>&lt;&lt;</button>
              <span className="muted" style={{ padding: '0 8px' }}>Page {page} of {totalPages} · {total} total</span>
              <button className="btn btn--sm" onClick={() => setPage(p => p + 1)} disabled={page >= totalPages}>&gt;&gt;</button>
              <button className="btn btn--sm" onClick={() => setPage(totalPages)} disabled={page >= totalPages}>&gt;&gt;|</button>
            </div>
            <button type="button" className="btn" onClick={createNew}>Add New</button>
          </div>
        </>
      )}
    </Layout>
  );
}
