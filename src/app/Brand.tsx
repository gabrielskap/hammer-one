export function Brand({ adaptive = false }: { adaptive?: boolean }) {
  const base = import.meta.env.BASE_URL
  return <div className={`brand ${adaptive ? 'brand-adaptive' : ''}`}>
    {adaptive && <img className="brand-color" src={`${base}hammer-consult-color.png`} alt="Hammer Consult" />}
    <img className="brand-white" src={`${base}hammer-consult-white.png`} alt="Hammer Consult" />
  </div>
}
