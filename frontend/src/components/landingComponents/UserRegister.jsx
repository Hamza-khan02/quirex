import React from 'react';
import { FaUser, FaEnvelope, FaKey } from "react-icons/fa";
import { FaLocationDot } from "react-icons/fa6";
import { IoMdCall } from "react-icons/io";
import { MdAddPhotoAlternate } from "react-icons/md";
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import Swal from 'sweetalert2';
import { Link, useNavigate } from 'react-router-dom';
import NavBar from './NavBar';
import AuthLayout from '../common/AuthLayout';
import { api } from '../../config/api';
import { SITE } from '../../config/site';

const schema = yup.object().shape({
  name: yup.string().required(),
  email: yup.string().email().required(),
  contact: yup.string().required(),
  password: yup.string().required().min(8).max(20),
  address: yup.string().required(),
  profile: yup.mixed().test('required', 'Profile picture is required', (files) => files?.length > 0)
});

const UserRegister = () => {

  const navigate = useNavigate();
  const { register, handleSubmit, reset, formState: { errors },
  } = useForm({
    resolver: yupResolver(schema),
  });


  const handleRegister = async (data) => {
      const formData = new FormData();

      formData.append('name', data.name);
      formData.append('email', data.email);
      formData.append('contact', data.contact);
      formData.append('password', data.password);
      formData.append('address', data.address);
      formData.append('profile', data.profile[0]);

      const response = await api.post('/api/user-register', formData);
      if (response?.data?.code === 200) {
        Swal.fire({
          title: "Registration Successful",
          text: `${response.data.message} Please log in.`,
          icon: "success"
        });
        reset();
        navigate('/login');
      } else {
        Swal.fire({
          title: "Registration Failed",
          text: response?.data?.message,
          icon: "error"
        });
      }
  };
  return (
    <>
      <NavBar />
      <AuthLayout
        wide
        visualTitle={`Join ${SITE.name}`}
        visualText="Create a free account to save homes and send requests."
        title="Create your account"
        subtitle="It takes a minute. You can change these details later from your profile."
      >
        <form onSubmit={handleSubmit(handleRegister)}>
          <div className="row g-3">
            <div className="col-md-6">
              <label className="form-label" htmlFor="reg-name">Your Name</label>
              <div className="input-group">
                <span className="input-group-text"><FaUser /></span>
                <input id="reg-name" type="text" {...register('name')} className="form-control" placeholder="Enter your name" autoComplete="name" />
              </div>
              {errors.name && <p className="text-danger">{errors.name.message}</p>}
            </div>

            <div className="col-md-6">
              <label className="form-label" htmlFor="reg-email">Your Email</label>
              <div className="input-group">
                <span className="input-group-text"><FaEnvelope /></span>
                <input id="reg-email" type="email" {...register('email')} className="form-control" placeholder="Enter your email" autoComplete="email" />
              </div>
              {errors.email && <p className="text-danger">{errors.email.message}</p>}
            </div>

            <div className="col-md-6">
              <label className="form-label" htmlFor="reg-contact">Phone Number</label>
              <div className="input-group">
                <span className="input-group-text"><IoMdCall /></span>
                <input id="reg-contact" type="tel" {...register('contact')} className="form-control" placeholder="Enter phone number" autoComplete="tel" />
              </div>
              {errors.contact && <p className="text-danger">{errors.contact.message}</p>}
            </div>

            <div className="col-md-6">
              <label className="form-label" htmlFor="reg-password">Password</label>
              <div className="input-group">
                <span className="input-group-text"><FaKey /></span>
                <input id="reg-password" type="password" {...register('password')} className="form-control" placeholder="8 to 20 characters" autoComplete="new-password" />
              </div>
              {errors.password && <p className="text-danger">{errors.password.message}</p>}
            </div>

            <div className="col-md-6">
              <label className="form-label" htmlFor="reg-address">Address</label>
              <div className="input-group">
                <span className="input-group-text"><FaLocationDot /></span>
                <input id="reg-address" type="text" {...register('address')} className="form-control" placeholder="Enter your address" autoComplete="street-address" />
              </div>
              {errors.address && <p className="text-danger">{errors.address.message}</p>}
            </div>

            <div className="col-md-6">
              <label className="form-label" htmlFor="reg-profile">Profile Picture</label>
              <div className="input-group">
                <span className="input-group-text"><MdAddPhotoAlternate /></span>
                <input id="reg-profile" type="file" accept="image/*" {...register('profile')} className="form-control" />
              </div>
              {errors.profile && <p className="text-danger">{errors.profile.message}</p>}
            </div>

            <div className="col-12 mt-4">
              <input type="submit" className="btn btn-login" value="Register" />
            </div>
          </div>
        </form>
        <p className="dh-auth-switch">Already have an account? <Link to="/login">Log in</Link></p>
      </AuthLayout>
    </>
  );
};

export default UserRegister;
