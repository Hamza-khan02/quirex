import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Swal from 'sweetalert2';
import NavBar from '../landingComponents/NavBar';
import PageHeader from '../common/PageHeader';
import AccountTabs from '../common/AccountTabs';
import { api } from '../../config/api';
import { VISIT_STATUS, formatDay, formatSlot, formatPlace } from '../../config/property';

// The user's site visits and what the admin decided about them.
const UserVisits = () => {
  const [list, setList] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const response = await api.get('/api/my-visits');
    if (response?.data?.code == 200) setList(response.data.data);
    setLoaded(true);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const cancel = async (item) => {
    const confirm = await Swal.fire({
      title: 'Cancel visit?',
      text: `Cancel your visit to "${item.title}" on ${formatDay(item.date)} at ${formatSlot(item.slot)}?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Yes, cancel it',
      cancelButtonText: 'Keep it',
    });
    if (!confirm.isConfirmed) return;
    const response = await api.post('/api/cancel-visit', { _id: item._id });
    Swal.fire({ title: 'Visits', text: response?.data?.message, icon: response?.data?.code == 200 ? 'success' : 'error' });
    load();
  };

  return (
    <>
      <NavBar />
      <PageHeader eyebrow="Visits" title="My Site Visits" subtitle="Visits you booked from a property's page. The admin confirms each time.">
        <AccountTabs />
      </PageHeader>
      <section className="dh-container py-5">
        <div className="table-responsive">
          <table className="table align-middle">
            <thead className='table table-dark'>
              <tr>
                <th>#</th>
                <th>Property</th>
                <th>Day</th>
                <th>Time</th>
                <th>Status</th>
                <th>Note</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.map((item, index) => (
                <tr key={item._id}>
                  <td>{index + 1}</td>
                  <td>
                    {item.propertyExists ? <Link to={`/property/${item.propertyId}`}>{item.title}</Link> : item.title}
                    {formatPlace(item) && <div className="small featuredp">{formatPlace(item)}</div>}
                  </td>
                  <td>{formatDay(item.date)}</td>
                  <td>{formatSlot(item.slot)}</td>
                  <td>
                    <span className={`badge ${VISIT_STATUS[item.status]?.badge}`}>{VISIT_STATUS[item.status]?.label}</span>
                    {item.isPast && item.status === 'confirmed' && <span className="badge bg-light text-dark ms-1">Past</span>}
                  </td>
                  <td className="message-cell">{item.note || '–'}</td>
                  <td>
                    {item.active && !item.isPast && (
                      <button type="button" onClick={() => cancel(item)} className="btn btn-sm btn-outline-danger">Cancel</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {loaded && list.length == 0 && (
          <p className='text-center featuredp mt-4'>
            You haven't booked any visits yet. Open a property and use <b>Book a Site Visit</b>.
          </p>
        )}
      </section>
    </>
  );
};

export default UserVisits;
