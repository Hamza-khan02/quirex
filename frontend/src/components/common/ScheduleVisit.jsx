import React, { useCallback, useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import Swal from 'sweetalert2';
import { IoCalendarOutline } from 'react-icons/io5';
import { api } from '../../config/api';
import { getUser } from '../../config/auth';
import { VISIT_STATUS, formatDay, formatSlot, localDay } from '../../config/property';

// Booking a visit to see a property in person, on its detail page. Users pick
// a day and a free time; the admin then confirms or declines it. A user with
// an upcoming visit sees it here instead of the form. Visitors are asked to
// log in; admins, owners and agents, and properties already sold or rented,
// get nothing.
const ScheduleVisit = ({ property }) => {
  const id = useId();
  const user = getUser();
  const isUser = user?.userType === 'user';
  const [visit, setVisit] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [date, setDate] = useState('');
  const [slots, setSlots] = useState([]);
  const [booked, setBooked] = useState([]);
  const [slot, setSlot] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  // Bumped to fetch the free times again, e.g. after a booking failed.
  const [slotsVersion, setSlotsVersion] = useState(0);

  const loadVisit = useCallback(async () => {
    if (!isUser) return;
    const response = await api.get(`/api/my-visits?propertyId=${property._id}`);
    if (response?.data?.code == 200) {
      setVisit(response.data.data.find((item) => item.active && !item.isPast) ?? null);
    }
    setLoaded(true);
  }, [isUser, property._id]);

  useEffect(() => {
    loadVisit();
  }, [loadVisit]);

  // The times already taken on the chosen day.
  useEffect(() => {
    if (!date) return undefined;
    let stale = false;
    api.get(`/api/property/${property._id}/booked-slots?date=${date}`).then((response) => {
      if (stale || response?.data?.code != 200) return;
      setSlots(response.data.data.slots);
      setBooked(response.data.data.booked);
    });
    return () => {
      stale = true;
    };
  }, [date, property._id, slotsVersion]);

  if ((user && user.userType !== 'user') || property.isSold) return null;

  const pickDate = (value) => {
    setDate(value);
    setSlot('');
    setSlots([]);
    setBooked([]);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!date || !slot) {
      Swal.fire({ title: 'Site Visit', text: 'Please choose a day and a time.', icon: 'error' });
      return;
    }
    setSaving(true);
    const response = await api.post('/api/visit-request', { propertyId: property._id, date, slot, message });
    setSaving(false);
    const ok = response?.data?.code == 200;
    Swal.fire({ title: 'Site Visit', text: response?.data?.message, icon: ok ? 'success' : 'error' });
    if (ok) {
      setDate('');
      setSlot('');
      setMessage('');
      loadVisit();
    } else {
      setSlotsVersion((v) => v + 1);
    }
  };

  const cancel = async () => {
    const confirm = await Swal.fire({
      title: 'Cancel visit?',
      text: `Cancel your visit on ${formatDay(visit.date)} at ${formatSlot(visit.slot)}?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Yes, cancel it',
      cancelButtonText: 'Keep it',
    });
    if (!confirm.isConfirmed) return;
    const response = await api.post('/api/cancel-visit', { _id: visit._id });
    Swal.fire({ title: 'Site Visit', text: response?.data?.message, icon: response?.data?.code == 200 ? 'success' : 'error' });
    loadVisit();
  };

  const status = visit ? VISIT_STATUS[visit.status] : null;

  return (
    <section className="amenity-card dh-tool" aria-labelledby={`${id}-title`}>
      <div className="dh-tool-head">
        <span className="dh-icon dh-icon-sm" aria-hidden="true"><IoCalendarOutline /></span>
        <div>
          <h2 id={`${id}-title`}>Book a Site Visit</h2>
          <p>See the property in person. We confirm the time with you.</p>
        </div>
      </div>

      {!user && (
        <>
          <p className="mb-3">Log in to choose a day and time for your visit.</p>
          <Link to="/login" className="dh-btn">Login to Book</Link>
        </>
      )}

      {isUser && !loaded && <p className="featuredp mb-0">Loading...</p>}

      {isUser && loaded && visit && (
        <div className="dh-visit-booked">
          <span className={`badge ${status?.badge}`}>{status?.label}</span>
          <p className="dh-visit-when">
            {formatDay(visit.date)}
            <span>at {formatSlot(visit.slot)}</span>
          </p>
          <p className="featuredp small mb-2">
            {visit.status === 'pending'
              ? 'Waiting for the admin to confirm this time.'
              : 'Your visit is confirmed. Please arrive on time.'}
          </p>
          {visit.note && <p className="dh-visit-note"><b>Note from us:</b> {visit.note}</p>}
          <div className="d-flex flex-wrap gap-2 mt-3">
            <button type="button" onClick={cancel} className="btn btn-sm btn-outline-danger">Cancel Visit</button>
            <Link to="/user-visits" className="btn btn-sm btn-outline-secondary">All My Visits</Link>
          </div>
        </div>
      )}

      {isUser && loaded && !visit && (
        <form onSubmit={submit}>
          <label htmlFor={`${id}-date`} className="form-label">Day</label>
          <input
            id={`${id}-date`}
            type="date"
            className="form-control"
            min={localDay(1)}
            max={localDay(60)}
            value={date}
            onChange={(event) => pickDate(event.target.value)}
            required
          />

          <fieldset className="mt-3">
            <legend className="form-label">Time</legend>
            {!date && <p className="featuredp small mb-0">Choose a day to see the free times.</p>}
            {date && slots.length > 0 && (
              <div className="dh-slots">
                {slots.map((item) => {
                  const taken = booked.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      className={`dh-slot ${slot === item ? 'is-selected' : ''}`}
                      onClick={() => setSlot(item)}
                      disabled={taken}
                      aria-pressed={slot === item}
                      title={taken ? 'Already booked' : undefined}
                    >
                      {formatSlot(item)}
                    </button>
                  );
                })}
              </div>
            )}
            {date && slots.length > 0 && booked.length === slots.length && (
              <p className="featuredp small mt-2 mb-0">Every time is booked on this day. Please pick another day.</p>
            )}
          </fieldset>

          <label htmlFor={`${id}-message`} className="form-label mt-3">Message (optional)</label>
          <textarea
            id={`${id}-message`}
            className="form-control"
            rows="2"
            maxLength={500}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="For example, who is coming with you"
          />

          <button type="submit" className="dh-btn mt-3 w-100" disabled={saving}>
            {saving ? 'Sending...' : 'Request Visit'}
          </button>
        </form>
      )}
    </section>
  );
};

export default ScheduleVisit;
