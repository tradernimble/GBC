export function Spinner() {
  return <div className="spinner" />;
}

export function Alert({ type = 'info', children, onClose }) {
  if (!children) return null;
  return (
    <div className={`alert alert--${type}`}>
      <div className="flex-between">
        <span>{children}</span>
        {onClose && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>×</button>
        )}
      </div>
    </div>
  );
}

const STATUS_CLASS = {
  'Draft': 'draft',
  'Submitted': 'submitted',
  'Pending SCO': 'pending',
  'Pending Final': 'pending',
  'Approved': 'approved',
  'Returned': 'returned',
};

export function StatusPill({ status }) {
  return <span className={`pill pill--${STATUS_CLASS[status] || 'draft'}`}>{status}</span>;
}

export function Modal({ title, children, onClose, footer }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal__header">
          <div className="flex-between">
            <span>{title}</span>
            <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>×</button>
          </div>
        </div>
        <div className="modal__body">{children}</div>
        {footer && <div className="modal__footer">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ children }) {
  return <div className="empty-state">{children}</div>;
}
