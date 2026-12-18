export function CatalogPlaceholder() {
  return (
    <div className="cc-grid cc-loading-cards" aria-hidden="true">
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="cc-card"><div className="cc-card-media" /><i /><i /></div>
      ))}
    </div>
  );
}
