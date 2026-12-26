import { useDropdowns } from '../../context/DropdownContext';

export function Field({ label, required, error, hint, children }) {
  return (
    <div className="field">
      {label && (
        <label className={`field__label${required ? ' field__label--required' : ''}`}>{label}</label>
      )}
      {children}
      {error && <span className="field__error">{error}</span>}
      {hint && !error && <span className="field__hint">{hint}</span>}
    </div>
  );
}

export function TextField({ label, value, onChange, required, error, hint, type = 'text', ...rest }) {
  return (
    <Field label={label} required={required} error={error} hint={hint}>
      <input
        type={type}
        value={value ?? ''}
        onChange={(e) => onChange?.(e.target.value)}
        {...rest}
      />
    </Field>
  );
}

export function NumberField({ label, value, onChange, required, error, hint, ...rest }) {
  return (
    <Field label={label} required={required} error={error} hint={hint}>
      <input
        type="number"
        value={value ?? ''}
        onChange={(e) => onChange?.(e.target.value === '' ? '' : Number(e.target.value))}
        {...rest}
      />
    </Field>
  );
}

export function CurrencyField({ label, value, onChange, required, error, hint, ...rest }) {
  return (
    <Field label={label} required={required} error={error} hint={hint}>
      <input
        type="number"
        step="0.01"
        value={value ?? ''}
        onChange={(e) => onChange?.(e.target.value === '' ? '' : Number(e.target.value))}
        {...rest}
      />
    </Field>
  );
}

export function DateField({ label, value, onChange, required, error, hint, ...rest }) {
  // The API returns ISO timestamps; <input type="date"> needs YYYY-MM-DD.
  const normalized = value ? String(value).slice(0, 10) : '';
  return (
    <Field label={label} required={required} error={error} hint={hint}>
      <input
        type="date"
        value={normalized}
        onChange={(e) => onChange?.(e.target.value || null)}
        {...rest}
      />
    </Field>
  );
}

export function TextArea({ label, value, onChange, required, error, hint, rows = 3, ...rest }) {
  return (
    <Field label={label} required={required} error={error} hint={hint}>
      <textarea
        rows={rows}
        value={value ?? ''}
        onChange={(e) => onChange?.(e.target.value)}
        {...rest}
      />
    </Field>
  );
}

export function SelectField({
  label, value, onChange, options = [], listName, placeholder = 'Select...',
  required, error, hint, ...rest
}) {
  const { options: listOptions } = useDropdowns();
  // A listName pulls values from the admin-managed dropdown master;
  // explicit options are the escape hatch for one-off, non-configurable lists.
  const resolved = listName ? listOptions(listName) : options;

  return (
    <Field label={label} required={required} error={error} hint={hint}>
      <select value={value ?? ''} onChange={(e) => onChange?.(e.target.value)} {...rest}>
        <option value="">{placeholder}</option>
        {resolved.map((opt) => {
          const val = typeof opt === 'object' ? opt.value : opt;
          const text = typeof opt === 'object' ? (opt.label ?? opt.value) : opt;
          return <option key={val} value={val}>{text}</option>;
        })}
      </select>
    </Field>
  );
}

export function YesNoField({ label, value, onChange, required, error, hint, ...rest }) {
  return (
    <SelectField
      label={label}
      value={value}
      onChange={onChange}
      options={['Yes', 'No']}
      required={required}
      error={error}
      hint={hint}
      {...rest}
    />
  );
}

// Label-on-the-left variant used by the dense legacy-style tables.
export function RowField({ label, children }) {
  return (
    <div className="row-field">
      <div className="row-field__label">{label}</div>
      <div className="row-field__value">{children}</div>
    </div>
  );
}
