import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Swal from 'sweetalert2';
import NavBar from '../landingComponents/NavBar';
import PageHeader from '../common/PageHeader';
import AccountTabs from '../common/AccountTabs';
import { api } from '../../config/api';
import { telLink } from '../../config/lister';
import { SITE } from '../../config/site';

const formatDate = (value) => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

// The address part of a mailto link. Encoded, so an address with ? or & in
// it can't add a CC or a subject of its own to the reply.
const mailTo = (email) => `mailto:${encodeURIComponent(email).replace(/%40/g, '@')}`;

// "Re: Agent Villa" with the buyer's message quoted, for the reply email.
const replyLink = (item) => {
  const subject = `Re: ${item.propertyTitle} on ${SITE.name}`;
  const quoted = item.message.split('\n').map((line) => `> ${line}`).join('\n');
  return `${mailTo(item.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`Hi ${item.name},\n\n\n\n${quoted}`)}`;
};

// Messages buyers sent an owner or agent from their properties' pages, newest
// first. Each can be answered by email or phone.
const ListerMessages = () => {
  const [list, setList] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const response = await api.get('/api/my-messages');
    if (response?.data?.code == 200) setList(response.data.data);
    setLoaded(true);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleRead = async (item) => {
    const response = await api.post('/api/my-message-read', { _id: item._id, isRead: !item.isRead });
    if (response?.data?.code == 200) load();
    else Swal.fire({ title: 'Messages', text: response?.data?.message, icon: 'error' });
  };

  const remove = async (item) => {
    const confirm = await Swal.fire({
      title: 'Delete message?',
      text: `Delete the message from ${item.name}? You won't be able to get it back.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Yes, delete it',
    });
    if (!confirm.isConfirmed) return;
    const response = await api.post('/api/delete-my-message', { _id: item._id });
    Swal.fire({ title: 'Messages', text: response?.data?.message, icon: response?.data?.code == 200 ? 'success' : 'error' });
    load();
  };

  const unread = list.filter((item) => !item.isRead).length;

  return (
    <>
      <NavBar />
      <PageHeader
        eyebrow="Messages"
        title="Messages from Buyers"
        subtitle={unread ? `${unread} new. Reply by email or give them a call.` : 'What buyers asked about your properties. Reply by email or give them a call.'}
      >
        <AccountTabs />
      </PageHeader>
      <section className="dh-container py-5">
        <div className="table-responsive">
          <table className="table align-middle">
            <thead className="table table-dark">
              <tr>
                <th>Received</th>
                <th>From</th>
                <th>Property</th>
                <th>Message</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.map((item) => (
                <tr key={item._id} className={item.isRead ? '' : 'fw-semibold'}>
                  <td className="text-nowrap">{formatDate(item.createdAt)}</td>
                  <td>
                    {item.name}
                    <div className="small"><a href={mailTo(item.email)}>{item.email}</a></div>
                    {item.contact && (
                      <div className="small">
                        {telLink(item.contact) ? <a href={telLink(item.contact)}>{item.contact}</a> : item.contact}
                      </div>
                    )}
                  </td>
                  <td>
                    {item.propertyExists ? <Link to={`/property/${item.propertyId}`}>{item.propertyTitle}</Link> : item.propertyTitle}
                  </td>
                  <td className="message-cell">{item.message}</td>
                  <td>
                    {item.isRead
                      ? <span className="badge bg-secondary">Read</span>
                      : <span className="badge bg-danger">New</span>}
                  </td>
                  <td>
                    <div className="d-flex flex-wrap gap-2">
                      <a href={replyLink(item)} className="btn btn-sm btn-outline-primary text-nowrap">Reply</a>
                      <button type="button" onClick={() => toggleRead(item)} className="btn btn-sm btn-outline-secondary text-nowrap">
                        {item.isRead ? 'Mark unread' : 'Mark read'}
                      </button>
                      <button type="button" onClick={() => remove(item)} className="btn btn-sm btn-outline-danger">Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {loaded && list.length == 0 && (
          <p className="text-center featuredp mt-4">
            No messages yet. Buyers can write to you from the page of any property listed under your name.
          </p>
        )}
      </section>
    </>
  );
};

export default ListerMessages;
