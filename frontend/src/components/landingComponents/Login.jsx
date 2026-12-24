import React from 'react'
import { FaEnvelope, FaKey } from "react-icons/fa";
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import Swal from 'sweetalert2';
import { Link, useLocation, useNavigate } from 'react-router-dom'
import NavBar from './NavBar';
import AuthLayout from '../common/AuthLayout';
import { api } from '../../config/api';
import { setSession, homePathFor } from '../../config/auth';

const schema = yup
  .object()
  .shape({
    email: yup.string().required().email(),
    password: yup.string().required().min(8).max(20),
  })

// A page of this site to go back to after logging in, from the link that
// sent the visitor here (the AI Home Planner's "Log in" button).
const returnPath = (state) => {
  const from = state?.from;
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : null;
};

const Login = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const { register, handleSubmit, watch, formState: { errors } } = useForm({
    resolver: yupResolver(schema),
  });
  const handleLogin = async (data) => {
    const response = await api.post('/api/login', data)
    if (response?.data?.code == 200) {
      const { token, user } = response.data.data;
      setSession(token, user);
      Swal.fire({
        title: "Login",
        text: response.data.message,
        icon: "success"
      });
      navigate(returnPath(location.state) ?? homePathFor(user))
    } else {
      Swal.fire({
        title: "Login",
        text: response?.data?.message,
        icon: "error"
      });
    }
  }
  return (
    <>
      <NavBar />
      <AuthLayout
        visualTitle="Welcome back"
        visualText="Pick up where you left off: your saved homes and requests are waiting."
        title="Login"
        subtitle="Enter your email and password to open your account."
      >
        <form onSubmit={handleSubmit((d) => handleLogin(d))}>
          <div className="mb-3">
            <label className="form-label" htmlFor="login-email">Your Email</label>
            <div className="input-group">
              <span className="input-group-text"><FaEnvelope /></span>
              <input id="login-email" type="email" {...register('email')} className="form-control" placeholder="Enter your email" autoComplete="email" />
            </div>
            {errors?.email && <p className='text-danger'>{errors?.email?.message}</p>}
          </div>
          <div className="mb-4">
            <div className="dh-label-row">
              <label className="form-label" htmlFor="login-password">Password</label>
              {/* Takes the email along, so it needn't be typed again. */}
              <Link to="/forgot-password" state={{ email: watch('email') }} className="dh-forgot-link">Forgot password?</Link>
            </div>
            <div className="input-group">
              <span className="input-group-text"><FaKey /></span>
              <input id="login-password" type="password" {...register('password')} className="form-control" placeholder="Password" autoComplete="current-password" />
            </div>
            {errors?.password && <p className='text-danger'>{errors?.password?.message}</p>}
          </div>
          <input type="submit" className="btn btn-login" value="Login" />
        </form>
        <p className="dh-auth-switch">New here? <Link to="/register">Create an account</Link></p>
      </AuthLayout>
    </>
  )
}

export default Login
