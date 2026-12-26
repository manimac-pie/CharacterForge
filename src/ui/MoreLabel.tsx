/** The words of a fold's own line: "More ▼" while it's shut, "Less ▲" once it's open. Goes inside its <summary>. */
export function MoreLabel({ more = 'More', less = 'Less' }: { more?: string; less?: string }) {
  return (
    <span className="more-lb">
      <span className="m">{more}</span>
      <span className="l">{less}</span>
      <i aria-hidden="true" />
    </span>
  );
}
