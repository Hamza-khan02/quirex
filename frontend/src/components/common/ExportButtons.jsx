import React, { useState } from 'react';
import Swal from 'sweetalert2';
import { HiOutlineArrowDownTray } from 'react-icons/hi2';
import { EXPORT_FORMATS, downloadExport } from '../../config/export';

// "Download: CSV | Excel" for an admin list. `dataset` is the export's
// name on the API; `label` says what is downloaded, e.g. "all users".
const ExportButtons = ({ dataset, label }) => {
  const [busy, setBusy] = useState(null);

  const download = async (format) => {
    setBusy(format);
    const error = await downloadExport(dataset, format);
    setBusy(null);
    if (error) Swal.fire({ title: 'Download', text: error, icon: 'error' });
  };

  return (
    <div className="dh-export" role="group" aria-label={`Download ${label}`}>
      <span className="dh-export-label">Download {label}:</span>
      {EXPORT_FORMATS.map((format) => (
        <button
          key={format.value}
          type="button"
          className="dh-btn dh-btn-glass dh-btn-sm"
          onClick={() => download(format.value)}
          disabled={busy !== null}
          aria-label={`Download ${label} as ${format.label}`}
        >
          <HiOutlineArrowDownTray aria-hidden="true" />
          {busy === format.value ? 'Preparing…' : format.label}
        </button>
      ))}
    </div>
  );
};

export default ExportButtons;
