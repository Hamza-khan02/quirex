import React, { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom';
import Swal from 'sweetalert2';
import NavBar from '../landingComponents/NavBar'
import PageHeader from '../common/PageHeader';
import ExportButtons from '../common/ExportButtons';
import VerifiedBadge from '../common/VerifiedBadge';
import { api, getImageUrl } from '../../config/api';
import { ACCOUNT_LABELS, isLister } from '../../config/auth';

// The list can be narrowed with ?show=: buyers, owners, agents, or the
// owners and agents still waiting to be verified.
const FILTERS = [
  { value: '', label: 'Everyone' },
  { value: 'user', label: 'Buyers' },
  { value: 'owner', label: 'Owners' },
  { value: 'agent', label: 'Agents' },
  { value: 'unverified', label: 'To verify' },
];

const matches = (show) => (user) => {
  if (!show) return true;
  if (show === 'unverified') return isLister(user) && !user.verified && !user.isBlocked;
  return user.userType === show;
};

const UserList = () => {
  const [data, setData] = useState([])
  const [loaded, setLoaded] = useState(false);
  const [params, setParams] = useSearchParams();
  const show = FILTERS.some((filter) => filter.value === params.get('show')) ? params.get('show') : '';

  const fetchData = useCallback(async () => {
    const response = await api.get('/api/admin-user-list');
    if (response?.data?.code == 200) {
      setData(response?.data?.data)
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData])

  const handleToggleBlock = (user) => {
    const block = !user.isBlocked;
    Swal.fire({
      title: block ? 'Block user?' : 'Unblock user?',
      text: block
        ? `${user.name} will be logged out and won't be able to log in.${isLister(user) ? ' Their properties will show as listed by our team.' : ''}`
        : `${user.name} will be able to log in again.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: block ? 'Yes, block' : 'Yes, unblock'
    }).then(async (result) => {
      if (!result.isConfirmed) return;
      const response = await api.post('/api/admin-toggle-block', { _id: user._id, isBlocked: block });
      Swal.fire({
        title: 'Users',
        text: response?.data?.message,
        icon: response?.data?.code == 200 ? 'success' : 'error'
      });
      fetchData();
    });
  }

  const handleVerify = async (user) => {
    const verify = !user.verified;
    const result = await Swal.fire({
      title: verify ? `Verify ${user.name}?` : `Remove ${user.name}'s Verified badge?`,
      text: verify
        ? `Only verify after checking who they are${user.userType === 'agent' ? ' and their RERA number' : ' and that they own the property'}. Buyers will see a Verified badge on their properties, and they'll get an email.`
        : 'Buyers will see them as not verified.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: verify ? 'Yes, verify' : 'Yes, remove it',
    });
    if (!result.isConfirmed) return;
    const response = await api.post('/api/admin-verify-user', { _id: user._id, verified: verify });
    Swal.fire({
      title: 'Verification',
      text: response?.data?.message,
      icon: response?.data?.code == 200 ? 'success' : 'error',
    });
    fetchData();
  };

  const shown = data.filter(matches(show));
  const waiting = data.filter(matches('unverified')).length;

  return (
    <div>
      <NavBar />
      <PageHeader eyebrow="Admin" title="Users" subtitle="Everyone with an account: buyers, property owners and agents. Blocked users cannot log in.">
        <ExportButtons dataset="users" label="all users" />
      </PageHeader>
      <div className="dh-container py-5">
        <nav className="dh-account-tabs mb-4" aria-label="Show">
          {FILTERS.map((filter) => (
            <button
              key={filter.value || 'all'}
              type="button"
              className={show === filter.value ? 'active' : ''}
              aria-pressed={show === filter.value}
              onClick={() => setParams(filter.value ? { show: filter.value } : {}, { replace: true })}
            >
              {filter.label}
              {filter.value === 'unverified' && waiting > 0 && <span className="badge bg-warning text-dark ms-1">{waiting}</span>}
            </button>
          ))}
        </nav>
        <div>
          <div className="table-responsive">
            <table className='table align-middle'>
              <thead className='table table-dark'>
                <tr>
                  <th>Sr.No.</th>
                  <th>Name</th>
                  <th>Account</th>
                  <th>Email</th>
                  <th>Contact</th>
                  <th>Address</th>
                  <th>Profile</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((item, index) => (
                  <tr key={item?._id}>
                    <td>{index + 1}</td>
                    <td>{item?.name}</td>
                    <td>
                      {ACCOUNT_LABELS[item.userType] ?? item.userType}
                      {item.userType === 'agent' && item.agency && <div className="small featuredp">{item.agency}</div>}
                      {item.userType === 'agent' && item.reraNumber && <div className="small featuredp">RERA {item.reraNumber}</div>}
                      {isLister(item) && (
                        <div className="small featuredp">{item.listings} {item.listings === 1 ? 'property' : 'properties'}</div>
                      )}
                    </td>
                    <td>{item?.email}</td>
                    <td>{item?.contact}</td>
                    <td>{item?.address}</td>
                    <td><img height="60" width="100" src={getImageUrl(item?.profile)} alt='' /></td>
                    <td>
                      <div className="d-flex flex-column align-items-start gap-1">
                        {item?.isBlocked
                          ? <span className="badge bg-danger">Blocked</span>
                          : <span className="badge bg-success">Active</span>}
                        {isLister(item) && (item.verified
                          ? <VerifiedBadge />
                          : <span className="badge bg-warning text-dark">Not verified</span>)}
                      </div>
                    </td>
                    <td>
                      <div className="d-flex flex-wrap gap-2">
                        {isLister(item) && (
                          <button onClick={() => handleVerify(item)} className={`btn btn-sm text-nowrap ${item.verified ? 'btn-outline-secondary' : 'btn-outline-success'}`}>
                            {item.verified ? 'Unverify' : 'Verify'}
                          </button>
                        )}
                        <button onClick={() => handleToggleBlock(item)} className='btn btn-sm btn-outline-danger'>
                          {item?.isBlocked ? 'Unblock' : 'Block'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {loaded && shown.length == 0 && <p className='text-center'>No Record Found!</p>}
        </div>
      </div>
    </div>
  )
}

export default UserList
