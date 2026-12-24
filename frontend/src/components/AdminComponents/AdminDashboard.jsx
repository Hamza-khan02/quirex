import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaBuilding, FaCheckCircle, FaTags, FaKey, FaUsers, FaEnvelopeOpenText, FaClipboardList, FaCalendarCheck } from 'react-icons/fa';
import NavBar from '../landingComponents/NavBar';
import PageHeader from '../common/PageHeader';
import { api } from '../../config/api';
import { getUser } from '../../config/auth';
import { formatPrice } from '../../config/property';
import RupeePrice from '../common/RupeePrice';
import DashboardCharts from './DashboardCharts';

const formatDate = (value) => new Date(value).toLocaleDateString();

const AdminDashboard = () => {
  const user = getUser();
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get('/api/admin-dashboard').then((response) => {
      if (response?.data?.code == 200) setData(response.data.data);
    });
  }, []);

  const counts = data?.counts;
  const cards = [
    {
      label: 'Pending Requests',
      value: counts?.pendingRequests,
      note: counts?.pendingRequests ? 'needs review' : null,
      icon: <FaClipboardList />,
      to: '/admin-requests',
    },
    {
      label: 'Visits to Confirm',
      value: counts?.pendingVisits,
      note: counts?.pendingVisits ? 'awaiting a reply' : null,
      icon: <FaCalendarCheck />,
      to: '/admin-visits',
    },
    { label: 'Total Properties', value: counts?.totalProperties, icon: <FaBuilding />, to: '/admin-list' },
    { label: 'Available', value: counts?.availableProperties, icon: <FaCheckCircle />, to: '/admin-list' },
    { label: 'Sold', value: counts?.soldProperties, icon: <FaTags />, to: '/admin-sold' },
    { label: 'Rented', value: counts?.rentedProperties, icon: <FaKey />, to: '/admin-sold' },
    {
      label: 'Users',
      value: counts?.totalUsers,
      // Owners and agents waiting to be verified come first: they need the
      // admin.
      note: [
        counts?.unverifiedListers ? `${counts.unverifiedListers} to verify` : null,
        counts?.blockedUsers ? `${counts.blockedUsers} blocked` : null,
      ].filter(Boolean).join(' · ') || null,
      icon: <FaUsers />,
      to: counts?.unverifiedListers ? '/admin-user?show=unverified' : '/admin-user',
    },
    {
      label: 'Enquiries',
      value: counts?.totalEnquiries,
      note: counts?.unreadEnquiries ? `${counts.unreadEnquiries} new` : null,
      icon: <FaEnvelopeOpenText />,
      to: '/admin-contact',
    },
  ];

  return (
    <>
      <NavBar />
      <PageHeader eyebrow="Admin" title="Dashboard" subtitle={`Welcome back, ${user?.name ?? 'admin'}. Here is what needs your attention.`}>
        <Link to="/admin-add" className="dh-btn mt-4">+ Add Property</Link>
      </PageHeader>
      <div className="dh-container py-5">

        <div className="row row-cols-2 row-cols-md-4 g-4">
          {cards.map((card) => (
            <div key={card.label} className="col">
              <Link to={card.to} className="text-decoration-none">
                <div className="amenity-card dh-dash-card">
                  <span className="dh-icon dh-icon-sm" aria-hidden="true">{card.icon}</span>
                  <p className="counter-number">{card.value ?? '–'}</p>
                  <p className="counter-text">{card.label}</p>
                  {card.note && <span className="badge bg-danger mt-2">{card.note}</span>}
                </div>
              </Link>
            </div>
          ))}
        </div>

        <DashboardCharts />

        <div className="row g-4 mt-4">
          <div className="col-lg-6">
            <div className="form-box h-100">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h5 className="mb-0 fw-bold">Recent Deals</h5>
                <Link to="/admin-sold" className="text-decoration-none">View all</Link>
              </div>
              {data?.recentSales?.length ? (
                <div className="table-responsive">
                <table className="table table-sm align-middle mb-0">
                  <thead>
                    <tr><th>Property</th><th>Type</th><th>Buyer</th><th>Price</th><th>Date</th></tr>
                  </thead>
                  <tbody>
                    {data.recentSales.map((sale) => (
                      <tr key={sale._id}>
                        <td>{sale.title}</td>
                        <td>{sale.dealType === 'rent' ? 'Rented' : 'Sold'}</td>
                        <td>{sale.buyer}</td>
                        <td>{formatPrice(sale.price, sale.listingType)}<RupeePrice price={sale.price} listingType={sale.listingType} /></td>
                        <td>{formatDate(sale.date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              ) : (
                <p className="featuredp mb-0">No deals yet.</p>
              )}
            </div>
          </div>

          <div className="col-lg-6">
            <div className="form-box h-100">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h5 className="mb-0 fw-bold">Recent Enquiries</h5>
                <Link to="/admin-contact" className="text-decoration-none">View all</Link>
              </div>
              {data?.recentEnquiries?.length ? (
                <div className="table-responsive">
                <table className="table table-sm align-middle mb-0">
                  <thead>
                    <tr><th>Name</th><th>Message</th><th>Date</th></tr>
                  </thead>
                  <tbody>
                    {data.recentEnquiries.map((enquiry) => (
                      <tr key={enquiry._id} className={enquiry.isRead ? '' : 'fw-semibold'}>
                        <td>
                          {enquiry.name}
                          {!enquiry.isRead && <span className="badge bg-danger ms-2">New</span>}
                        </td>
                        <td className="text-truncate" style={{ maxWidth: '220px' }}>{enquiry.message}</td>
                        <td>{formatDate(enquiry.date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              ) : (
                <p className="featuredp mb-0">No enquiries yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default AdminDashboard;
