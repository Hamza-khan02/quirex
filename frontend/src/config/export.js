// Downloads of admin data as spreadsheets (GET /api/admin-export/:dataset).
import { api } from './api';
import { browserTimeZone } from './charts';

export const EXPORT_FORMATS = [
  { value: 'csv', label: 'CSV' },
  { value: 'xlsx', label: 'Excel' },
];

const FALLBACK_ERROR = 'Could not download the file. Please try again.';

// Saves a file in the browser's downloads.
const saveFile = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// Downloads one dataset (properties, users, deals, requests, visits or
// enquiries) as csv or xlsx, with dates in the admin's time zone. Returns
// null when it worked, otherwise a message to show.
export const downloadExport = async (dataset, format) => {
  const timeZone = browserTimeZone();
  const response = await api.get(`/api/admin-export/${dataset}`, {
    params: { format, tz: timeZone },
    responseType: 'blob',
  });
  if (response?.status === 200 && response.data instanceof Blob) {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
    saveFile(response.data, `quirex-${dataset}-${day}.${format}`);
    return null;
  }
  // Errors are JSON; asked for a file, axios hands them over as a Blob.
  if (response?.data instanceof Blob) {
    try {
      return JSON.parse(await response.data.text()).message || FALLBACK_ERROR;
    } catch {
      return FALLBACK_ERROR;
    }
  }
  return response?.data?.message || FALLBACK_ERROR;
};
