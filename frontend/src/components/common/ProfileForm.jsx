import React from 'react';
import { FaUser, FaEnvelope, FaKey } from "react-icons/fa";
import { IoMdCall } from "react-icons/io";
import { MdAddPhotoAlternate } from "react-icons/md";
import { FaLocationDot, FaBuilding, FaIdCard } from "react-icons/fa6";
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import Swal from 'sweetalert2';
import { api, getImageUrl } from '../../config/api';
import { getUser, updateStoredUser, isLister, ACCOUNT_LABELS } from '../../config/auth';
import { RERA_PATTERN } from '../../config/lister';
import VerifiedBadge from './VerifiedBadge';

const schema = yup.object().shape({
  name: yup.string().required(),
  contact: yup.string().required(),
  // Optional: an empty field keeps the current password.
  password: yup
    .string()
    .transform((value) => (value === '' ? undefined : value))
    .min(8)
    .max(20),
  address: yup.string().required(),
  // Optional: no file keeps the current picture.
  profile: yup.mixed(),
  // Agents only, both optional.
  agency: yup.string().trim().max(100, 'The agency name can be 100 characters at most.'),
  reraNumber: yup
    .string()
    .trim()
    .max(50, 'The RERA number can be 50 characters at most.')
    .test('rera', 'Use letters, digits, spaces and / . - only.', (value) => !value || RERA_PATTERN.test(value)),
});

// Shared by the admin, user, owner and agent profile pages: a card with the
// picture and email next to the form. Agents also edit their agency and RERA
// number.
const ProfileForm = () => {
  const user = getUser();
  const isAgent = user?.userType === 'agent';
  const { register, handleSubmit, reset, formState: { errors } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: {
      name: user?.name ?? '',
      contact: user?.contact ?? '',
      address: user?.address ?? '',
      password: '',
      agency: user?.agency ?? '',
      reraNumber: user?.reraNumber ?? '',
    },
  });

  const handleUpdate = async (data) => {
    const formData = new FormData();
    formData.append('name', data.name);
    formData.append('contact', data.contact);
    formData.append('address', data.address);
    if (data.password) formData.append('password', data.password);
    if (data.profile?.[0]) formData.append('profile', data.profile[0]);
    if (isAgent) {
      formData.append('agency', data.agency ?? '');
      formData.append('reraNumber', data.reraNumber ?? '');
    }

    const response = await api.put('/api/user-update', formData);
    if (response?.data?.code === 200) {
      const saved = response.data.data;
      updateStoredUser(saved);
      reset({ name: saved.name, contact: saved.contact, address: saved.address, password: '', agency: saved.agency ?? '', reraNumber: saved.reraNumber ?? '' });
      Swal.fire({ title: "Profile Update", text: response.data.message, icon: "success" });
    } else {
      Swal.fire({ title: "Profile Update", text: response?.data?.message, icon: "error" });
    }
  };

  return (
    <div className="dh-container dh-overlap pb-5">
      <div className="row g-4">
        <div className="col-lg-4">
          <div className="amenity-card dh-profile-card">
            <div className="dh-avatar">
              {user?.profile
                ? <img src={getImageUrl(user.profile)} alt="" />
                : <span aria-hidden="true">{(user?.name ?? '?').charAt(0).toUpperCase()}</span>}
            </div>
            <h2>{user?.name}</h2>
            <p className="mb-2">{user?.email}</p>
            <span className="badge bg-info">{ACCOUNT_LABELS[user?.userType] ?? 'Member'}</span>
            {isLister(user) && (
              <p className="mt-3 mb-0 small">
                {user.verified ? <VerifiedBadge /> : 'Not verified yet: our team will check your details.'}
              </p>
            )}
            {isAgent && user.agency && <p className="mt-2 mb-0 small">{user.agency}</p>}
          </div>
        </div>
        <div className="col-lg-8">
          <div className="form-box">
            <form onSubmit={handleSubmit(handleUpdate)}>
              <div className="row g-3">

                <div className="col-md-6">
                  <label className="form-label">Your Name</label>
                  <div className="input-group">
                    <span className="input-group-text"><FaUser /></span>
                    <input type="text" {...register('name')} className="form-control" placeholder="Enter your name" />
                  </div>
                  {errors.name && <p className="text-danger">{errors.name.message}</p>}
                </div>

                <div className="col-md-6">
                  <label className="form-label">Your Email</label>
                  <div className="input-group">
                    <span className="input-group-text"><FaEnvelope /></span>
                    <input type="email" value={user?.email ?? ''} readOnly className="form-control" />
                  </div>
                </div>

                <div className="col-md-6">
                  <label className="form-label">Phone Number</label>
                  <div className="input-group">
                    <span className="input-group-text"><IoMdCall /></span>
                    <input type="tel" {...register('contact')} className="form-control" placeholder="Enter phone number" />
                  </div>
                  {errors.contact && <p className="text-danger">{errors.contact.message}</p>}
                </div>

                <div className="col-md-6">
                  <label className="form-label">New Password</label>
                  <div className="input-group">
                    <span className="input-group-text"><FaKey /></span>
                    <input type="password" {...register('password')} className="form-control" placeholder="Leave blank to keep current" autoComplete="new-password" />
                  </div>
                  {errors.password && <p className="text-danger">{errors.password.message}</p>}
                </div>

                <div className="col-md-6">
                  <label className="form-label">Address</label>
                  <div className="input-group">
                    <span className="input-group-text"><FaLocationDot /></span>
                    <input type="text" {...register('address')} className="form-control" placeholder="Enter Your Address" />
                  </div>
                  {errors.address && <p className="text-danger">{errors.address.message}</p>}
                </div>

                <div className="col-md-6">
                  <label className="form-label">Profile Picture (optional)</label>
                  <div className="input-group">
                    <span className="input-group-text"><MdAddPhotoAlternate /></span>
                    <input type="file" accept="image/*" {...register('profile')} className="form-control" />
                  </div>
                </div>

                {isAgent && (
                  <>
                    <div className="col-md-6">
                      <label className="form-label" htmlFor="pf-agency">Agency (optional)</label>
                      <div className="input-group">
                        <span className="input-group-text"><FaBuilding /></span>
                        <input id="pf-agency" type="text" {...register('agency')} className="form-control" placeholder="The agency you work for" />
                      </div>
                      {errors.agency && <p className="text-danger">{errors.agency.message}</p>}
                    </div>

                    <div className="col-md-6">
                      <label className="form-label" htmlFor="pf-rera">RERA Number (optional)</label>
                      <div className="input-group">
                        <span className="input-group-text"><FaIdCard /></span>
                        <input id="pf-rera" type="text" {...register('reraNumber')} className="form-control" placeholder="e.g. A51700012345" />
                      </div>
                      {errors.reraNumber && <p className="text-danger">{errors.reraNumber.message}</p>}
                    </div>
                  </>
                )}

                {isLister(user) && user.verified && (
                  <p className="form-text mb-0">
                    Changing your name{isAgent ? ', agency or RERA number' : ''} removes the Verified badge until our team checks your details again.
                  </p>
                )}

                <div className="mt-4">
                  <input type="submit" className="btn px-5 btn-login" value="Update" />
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProfileForm;
