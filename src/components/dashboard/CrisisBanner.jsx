import { FiPhone, FiX } from 'react-icons/fi';
import { HELPLINES } from '../../config/helplines';

// Crisis banner (step 2.5): shown when a patient's message is scored high risk by the
// emotion service. Numbers come from config/helplines.js only. Institutions only.
const telHref = (number) => `tel:${number.replace(/[^0-9+]/g, '')}`;

/** @param {{ onClose?: () => void }} props onClose: hide the banner (no button if omitted) */
// eslint-disable-next-line react/prop-types
const CrisisBanner = ({ onClose }) => (
  <div role="alert" className="mx-3 my-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 shadow-sm">
    <div className="flex items-start justify-between gap-2">
      <div>
        <p className="text-sm font-semibold text-red-700">You don&apos;t have to go through this alone</p>
        <p className="mt-0.5 text-xs text-red-600">
          If you are thinking about hurting yourself or are in danger, please talk to someone right now.
          These lines are free and open 24/7:
        </p>
      </div>
      {onClose && (
        <button type="button" onClick={onClose} className="shrink-0 rounded-full p-1 text-red-400 hover:bg-red-100 hover:text-red-600" title="Hide" aria-label="Hide helplines">
          <FiX className="h-4 w-4" />
        </button>
      )}
    </div>
    <ul className="mt-2 flex flex-wrap gap-2">
      {HELPLINES.map((h) => (
        <li key={h.id}>
          <a
            href={telHref(h.numbers[0])}
            className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-red-700 border border-red-200 hover:bg-red-100"
            title={h.note}
          >
            <FiPhone className="h-3 w-3" />
            {h.name} {h.numbers[0]}
          </a>
        </li>
      ))}
    </ul>
  </div>
);

export default CrisisBanner;
