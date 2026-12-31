import { useDropdowns } from '../../context/DropdownContext';
import { withCurrent } from '../../utils/format';
import CurrencyInput from './CurrencyInput';

/**
 * Renders a table of repeatable rows driven by a column spec, so adding a
 * field to a repeatable section is a data change rather than new JSX.
 *
 * Column spec: { key, label, type, listName, options, width, readOnly, render }
 * type: text | number | currency | date | select | yesno
 */
export default function RepeatableTable({
  columns,
  rows = [],
  onChange,
  newRow = {},
  minRows = 1,
  disabled = false,
  totals = null,
  addLabel = 'Add Row',
  showAddButton = false,
}) {
  const { options: listOptions } = useDropdowns();

  const update = (index, key, value) => {
    const next = rows.map((r, i) => (i === index ? { ...r, [key]: value } : r));
    onChange(next);
  };

  const addRow = (index) => {
    const next = [...rows];
    next.splice(index + 1, 0, { ...newRow });
    onChange(next);
  };

  const removeRow = (index) => {
    if (rows.length <= minRows) return;
    onChange(rows.filter((_, i) => i !== index));
  };

  const renderCell = (col, row, index) => {
    if (col.render) return col.render(row, index, (key, value) => update(index, key, value));

    const value = row[col.key];
    const common = {
      disabled: disabled || col.readOnly,
      value: value ?? '',
      onChange: (e) => update(index, col.key, e.target.value),
    };

    switch (col.type) {
      case 'select': {
        const opts = withCurrent(col.listName ? listOptions(col.listName) : (col.options || []), value);
        return (
          <select {...common}>
            <option value="" disabled>{col.placeholder || 'Select...'}</option>
            {opts.map((o) => {
              const v = typeof o === 'object' ? o.value : o;
              const t = typeof o === 'object' ? (o.label ?? o.value) : o;
              return <option key={v} value={v}>{t}</option>;
            })}
          </select>
        );
      }
      case 'yesno':
        return (
          <select {...common}>
            <option value="" disabled>Select...</option>
            <option value="Yes">Yes</option>
            <option value="No">No</option>
          </select>
        );
      case 'date':
        return (
          <input
            type="date"
            disabled={common.disabled}
            value={value ? String(value).slice(0, 10) : ''}
            onChange={(e) => update(index, col.key, e.target.value || null)}
          />
        );
      case 'currency':
        return (
          <CurrencyInput
            disabled={common.disabled}
            value={value}
            onChange={(v) => update(index, col.key, v)}
          />
        );
      case 'number':
        return (
          <input
            type="number"
            step="any"
            disabled={common.disabled}
            value={value ?? ''}
            onChange={(e) => update(index, col.key, e.target.value === '' ? '' : Number(e.target.value))}
          />
        );
      default:
        return <input type="text" {...common} placeholder={col.placeholder} />;
    }
  };

  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                className={`col--${col.type || 'text'}`}
                style={col.width ? { width: col.width, minWidth: col.width } : undefined}
              >{col.label}</th>
            ))}
            {!disabled && <th className="data-table__actions" />}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length + (disabled ? 0 : 1)} className="text-center muted">
                No rows yet.
              </td>
            </tr>
          )}
          {rows.map((row, index) => (
            <tr key={row.id || index}>
              {columns.map((col) => (
                <td key={col.key} className={`col--${col.type || 'text'}`}>
                  {renderCell(col, row, index)}
                </td>
              ))}
              {!disabled && (
                <td className="data-table__actions">
                  <button
                    type="button"
                    className="row-btn row-btn--add"
                    onClick={() => addRow(index)}
                    title="Add row below"
                  >+</button>
                  <button
                    type="button"
                    className="row-btn row-btn--remove"
                    onClick={() => removeRow(index)}
                    disabled={rows.length <= minRows}
                    title="Remove row"
                  >−</button>
                </td>
              )}
            </tr>
          ))}
          {totals && (
            <tr className="data-table__totals">
              {columns.map((col) => (
                <td key={col.key} className={`col--${col.type || 'text'}`}>
                  {totals[col.key] ?? ''}
                </td>
              ))}
              {!disabled && <td />}
            </tr>
          )}
        </tbody>
      </table>
      {showAddButton && !disabled && (
        <button type="button" className="btn btn--secondary btn--sm mt-2" onClick={() => addRow(rows.length - 1)}>
          {addLabel}
        </button>
      )}
    </div>
  );
}
