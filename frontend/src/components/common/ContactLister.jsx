import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import Swal from 'sweetalert2';
import { IoChatbubblesOutline } from 'react-icons/io5';
import { api } from '../../config/api';
import { getUser } from '../../config/auth';
import { listerLabel } from '../../config/lister';

const MAX_MESSAGE = 1000;

const firstName = (name) => String(name ?? '').trim().split(/\s+/)[0] || 'them';

// A message to the owner or agent of a property, on its page. They get it
// by email with the user's name, email and phone, and under Messages.
// Visitors are asked to log in. Admins, owners and agents don't get the
// form, and neither do properties without a lister or already taken.
const ContactLister = ({ property }) => {
  const id = useId();
  const user = getUser();
  const lister = property.lister;
  const [message, setMessage] = useState(`Hi, I'm interested in "${property.title}". Is it still available?`);
  const [saving, setSaving] = useState(false);

  if (!lister || property.isSold || (user && user.userType !== 'user')) return null;
  const who = listerLabel(lister);

  const submit = async (event) => {
    event.preventDefault();
    if (!message.trim()) {
      Swal.fire({ title: `Message the ${who}`, text: 'Please write a message.', icon: 'error' });
      return;
    }
    setSaving(true);
    const response = await api.post(`/api/property/${property._id}/message`, { message });
    setSaving(false);
    const ok = response?.data?.code == 200;
    Swal.fire({ title: `Message the ${who}`, text: response?.data?.message, icon: ok ? 'success' : 'error' });
    if (ok) setMessage('');
  };

  return (
    <section id="contact-lister" className="amenity-card dh-tool" aria-labelledby={`${id}-title`}>
      <div className="dh-tool-head">
        <span className="dh-icon dh-icon-sm" aria-hidden="true"><IoChatbubblesOutline /></span>
        <div>
          <h2 id={`${id}-title`}>Message the {who}</h2>
          <p>Ask {firstName(lister.name)} about this property directly.</p>
        </div>
      </div>

      {!user && (
        <>
          <p className="mb-3">Log in to send {lister.name} a message.</p>
          <Link to="/login" className="dh-btn">Login to Message</Link>
        </>
      )}

      {user && (
        <form onSubmit={submit}>
          <label htmlFor={`${id}-message`} className="form-label">Your message</label>
          <textarea
            id={`${id}-message`}
            className="form-control"
            rows="4"
            maxLength={MAX_MESSAGE}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            required
          />
          <p className="dh-tool-note">
            {lister.name} gets your name, email ({user.email}) and phone ({user.contact}) to reply to you.
          </p>
          <button type="submit" className="dh-btn mt-3 w-100" disabled={saving}>
            {saving ? 'Sending...' : 'Send Message'}
          </button>
        </form>
      )}
    </section>
  );
};

export default ContactLister;
