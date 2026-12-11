export function Brand({ adaptive = false, sidebar = false }: { adaptive?: boolean; sidebar?: boolean }) {
  const base = import.meta.env.BASE_URL
  if (sidebar) return <div className="brand brand-sidebar">
    <img src={base + 'hammer-consult-sidebar.png'} alt="Hammer Consult" />
  </div>
  return <div className={`brand ${adaptive ? 'brand-adaptive' : ''}`}>
    {adaptive && <img className="brand-color" src={`${base}hammer-consult-color.png`} alt="Hammer Consult" />}
    <img className="brand-white" src={`${base}hammer-consult-white.png`} alt="Hammer Consult" />
  </div>
}
