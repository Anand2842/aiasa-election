export default function Loading() {
  return (
    <div role="status" aria-label="Loading">
      <div className="skeleton h-9 w-56" />
      <div className="skeleton mt-8 h-28" />
      <div className="skeleton mt-6 h-64" />
    </div>
  );
}
