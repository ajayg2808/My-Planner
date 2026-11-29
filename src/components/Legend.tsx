import { useState } from 'react';
import { ChevronDown } from 'lucide-react';

export function Legend() {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="legend-container">
      <button
        type="button"
        className="legend__toggle"
        aria-expanded={expanded}
        aria-controls="calendar-legend"
        onClick={() => setExpanded((current) => !current)}
      >
        <span>Legend</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <ul id="calendar-legend" className={`legend${expanded ? ' is-expanded' : ''}`} aria-label="Legend">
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
          Bridge Day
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
    </div>
  );
}
