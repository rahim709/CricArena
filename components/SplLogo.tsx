export default function SplLogo({ inverse = false }:{inverse?:boolean}) {
  return <span className={`spl-logo${inverse ? ' spl-logo-inverse' : ''}`} role="img" aria-label="SPL — Semapur Premier League">
    <svg className="spl-logo-emblem" viewBox="0 0 52 60" fill="none" aria-hidden="true">
      <path d="M26 3 47 10v20c0 12-9 21-21 27C14 51 5 42 5 30V10L26 3Z" fill="currentColor"/>
      <path d="M26 7 43 13v17c0 10-7 18-17 23C16 48 9 40 9 30V13L26 7Z" stroke="white" strokeOpacity=".28"/>
      <path d="M17 26v15m7-15v15m7-15v15M15 24h11m1 0h6" stroke="white" strokeWidth="2.8" strokeLinecap="round"/>
      <path d="m29 19 8-9" stroke="#D9B96B" strokeWidth="2.6" strokeLinecap="round"/>
      <path d="m23 24 6-7 5 4-6 7a3 3 0 0 1-5-4Z" fill="#D9B96B"/>
      <circle cx="36.5" cy="37" r="4.5" fill="#D9B96B"/>
      <path d="M35 33.5c2 2 3 4 3 7" stroke="#173E66" strokeWidth="1" strokeDasharray="1.2 1.2"/>
    </svg>
    <span className="spl-logo-wordmark"><span className="spl-logo-name">SPL<span className="spl-logo-season">SEASON 2</span></span><span className="spl-logo-description">SEMAPUR PREMIER LEAGUE</span></span>
  </span>;
}
