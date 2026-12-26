export default function Section({ title, children, align = 'center', solid = false, actions }) {
  const classes = [
    'section__header',
    align === 'left' ? 'section__header--left' : '',
    solid ? 'section__header--solid' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className="section">
      {title && (
        <div className={classes}>
          {actions ? (
            <div className="flex-between">
              <span>{title}</span>
              <span>{actions}</span>
            </div>
          ) : title}
        </div>
      )}
      <div className="section__body">{children}</div>
    </div>
  );
}
