/** Armor class on a shield drawn in a double gold line, with what it's made of beside it, and what of your gear doesn't count. */
export function AcShield({ ac, note, more }: { ac: number; note: string; more: string[] }) {
  return (
    <p className="ac-mark">
      <span className="n">
        <svg viewBox="0 0 116 132" aria-hidden="true">
          <path strokeWidth="3.4" d="M18 4H98A14 14 0 0 0 112 18V60C112 92 90 114 58 128C26 114 4 92 4 60V18A14 14 0 0 0 18 4Z" />
          <path strokeWidth="1.6" opacity=".75" d="M24 11H92A20 20 0 0 0 105 24V60C105 87 86 107 58 120C30 107 11 87 11 60V24A20 20 0 0 0 24 11Z" />
        </svg>
        <b>{ac}</b>
      </span>
      <span className="tx">
        Armor class
        <small>{note}</small>
        {more.map((x) => (
          <small key={x}>{x}</small>
        ))}
      </span>
    </p>
  );
}
