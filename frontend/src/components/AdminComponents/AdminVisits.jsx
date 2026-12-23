import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Swal from 'sweetalert2';
import NavBar from '../landingComponents/NavBar';
import PageHeader from '../common/PageHeader';
import ExportButtons from '../common/ExportButtons';
import { api } from '../../config/api';
import { VISIT_STATUS, formatDay, formatSlot } from '../../config/property';

const FILTERS = [
  { value: 'pending', label: 'Pending' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'declined', label: 'Declined' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: '', label: 'All' },
];

// Site visits users booked. The admin confirms a time or declines it, and
// can call off a confirmed visit. Notes are shown to the user.
const AdminVisits = () => {
  const [status, setStatus] = useState('pending');
  const [list, setList] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const response = await api.get(`/api/admin-visit-list${status ? `?status=${status}` : ''}`);
    if (response?.data?.code == 200) setList(response.data.data);
    setLoaded(true);
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  // Asks for an optional note, then confirms or declines the visit.
  const decide = async (item, action) => {
    const confirming = action === 'confirm';
    const result = await Swal.fire({
      title: confirming ? 'Confirm visit?' : item.status === 'confirmed' ? 'Call off visit?' : 'Decline visit?',
      text: `${item.name} · "${item.title}" · ${formatDay(item.date)} at ${formatSlot(item.slot)}`,
      input: 'textarea',
      inputLabel: confirming ? 'Note for the visitor (optional), e.g. who will meet them' : 'Reason (optional, shown to the visitor)',
      inputAttributes: { maxlength: '500', 'aria-label': 'Note for the visitor' },
      icon: confirming ? 'question' : 'warning',
      showCancelButton: true,
      confirmButtonColor: confirming ? '#3085d6' : '#d33',
      confirmButtonText: confirming ? 'Confirm' : 'Decline',
    });
    if (!result.isConfirmed) return;
    const response = await api.post(confirming ? '/api/admin-confirm-visit' : '/api/admin-decline-visit', {
      _id: item._id,
      note: result.value || '',
    });
    Swal.fire({ title: 'Visits', text: response?.data?.message, icon: response?.data?.code == 200 ? 'success' : 'error' });
    load();
  };

  return (
    <div>
      <NavBar />
      <PageHeader eyebrow="Admin" title="Site Visits" subtitle="Confirm or decline the visits users have booked to see a property.">
        <ExportButtons dataset="visits" label="all visits" />
      </PageHeader>
      <div className="dh-container py-5">
        <div className="d-flex flex-wrap justify-content-center gap-2 my-3" role="group" aria-label="Filter visits">
          {FILTERS.map((filter) => (
            <button
              key={filter.label}
              type="button"
              onClick={() => setStatus(filter.value)}
              className={`btn btn-sm px-3 ${status === filter.value ? 'btn1' : 'btn-outline-secondary'}`}
              aria-pressed={status === filter.value}
            >
              {filter.label}
            </button>
          ))}
        </div>

        <div className="table-responsive">
          <table className='table align-middle'>
            <thead className='table table-dark'>
              <tr>
                <th>#</th>
                <th>Day &amp; Time</th>
                <th>Visitor</th>
                <th>Property</th>
                <th>Message</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.map((item, index) => {
                const canDecide = item.active && !item.isPast;
                return (
                  <tr key={item._id}>
                    <td>{index + 1}</td>
                    <td>
                      <div className="fw-semibold">{formatDay(item.date)}</div>
                      <div className="small featuredp">{formatSlot(item.slot)}</div>
                    </td>
                    <td>
                      <div className="fw-semibold">{item.name}</div>
                      <div className="small featuredp">{item.email}{item.contact ? ` · ${item.contact}` : ''}</div>
                    </td>
                    <td>{item.propertyExists ? <Link to={`/property/${item.propertyId}`}>{item.title}</Link> : item.title}</td>
                    <td className="message-cell">{item.message || '–'}</td>
                    <td>
                      <span className={`badge ${VISIT_STATUS[item.status]?.badge}`}>{VISIT_STATUS[item.status]?.label}</span>
                      {item.isPast && item.status === 'confirmed' && <span className="badge bg-light text-dark ms-1">Past</span>}
                      {item.note && <div className="small featuredp message-cell mt-1">{item.note}</div>}
                    </td>
                    <td>
                      {canDecide && (
                        <div className="d-flex gap-2">
                          {item.status === 'pending' && (
                            <button type="button" onClick={() => decide(item, 'confirm')} className="btn btn-sm btn-outline-primary">Confirm</button>
                          )}
                          <button type="button" onClick={() => decide(item, 'decline')} className="btn btn-sm btn-outline-danger">
                            {item.status === 'confirmed' ? 'Call Off' : 'Decline'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {loaded && list.length == 0 && <p className='text-center'>No visits here.</p>}
      </div>
    </div>
  );
};

export default AdminVisits;
