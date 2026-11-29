export function Legend() {
  return (
    <ul className="legend" aria-label="Legend">
      <li>
        <span className="swatch swatch--holiday" aria-hidden="true">
          ★
        </span>
        Public holiday
      </li>
      <li>
        <span className="swatch swatch--company-holiday" aria-hidden="true">
          ✦
        </span>
        Company holiday
      </li>
      <li>
        <span className="swatch swatch--festival" aria-hidden="true">
          ★
        </span>
        Festival option
      </li>
      <li>
        <span className="swatch swatch--marker" aria-hidden="true">
          ✓
        </span>
        Festival taken
      </li>
      <li>
        <span className="swatch swatch--bridge" aria-hidden="true">
          ◆
        </span>
        Suggested day off
      </li>
      <li>
        <span className="swatch swatch--marker" aria-hidden="true">
          ●
        </span>
        Confirmed
      </li>
      <li>
        <span className="swatch swatch--tentative" aria-hidden="true">
          ◌
        </span>
        Tentative
      </li>
      <li>
        <span className="swatch swatch--half" aria-hidden="true">
          ◧
        </span>
        Half day
      </li>
      <li>
        <span className="swatch swatch--today" aria-hidden="true" />
        Today
      </li>
    </ul>
  );
}
