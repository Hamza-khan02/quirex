import React, { useState } from 'react';
import { FaEnvelope, FaEnvelopeOpenText } from 'react-icons/fa';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import Swal from 'sweetalert2';
import { Link, useLocation } from 'react-router-dom';
import NavBar from './NavBar';
import AuthLayout from '../common/AuthLayout';
import { api } from '../../config/api';

const schema = yup.object().shape({
  email: yup.string().trim().required('Enter your email.').email('Enter a valid email address.'),
});

// Asks for a password reset link by email. The answer is the same whether or
// not the email has an account.
const ForgotPassword = () => {
  const location = useLocation();
  // The message once the link is on its way.
  const [sent, setSent] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
    // The email typed on the login page, if any.
    defaultValues: { email: location.state?.email ?? '' },
  });

  const submit = async ({ email }) => {
    let response;
    try {
      response = await api.post('/api/forgot-password', { email });
    } catch {
      response = null;
    }
    if (response?.data?.code == 200) {
      setSent(response.data.message);
      return;
    }
    Swal.fire({
      title: 'Forgot password',
      text: response?.data?.message || 'The server could not be reached. Please try again.',
      icon: 'error',
    });
  };

  return (
    <>
      <NavBar />
      <AuthLayout
        visualTitle="Locked out?"
        visualText="It happens. We'll email you a link to choose a new password, and you'll be back in a minute."
        title="Forgot your password?"
        subtitle="Enter the email you log in with. We'll send you a link to choose a new password."
      >
        {sent ? (
          <div className="dh-auth-done" role="status">
            <FaEnvelopeOpenText className="dh-auth-done-icon" aria-hidden="true" />
            <h2>Check your email</h2>
            <p>{sent}</p>
            <Link to="/login" className="btn btn-login">Back to login</Link>
            <button type="button" className="btn btn-link" onClick={() => setSent('')}>Use another email</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit(submit)} noValidate>
            <div className="mb-4">
              <label className="form-label" htmlFor="forgot-email">Your Email</label>
              <div className="input-group">
                <span className="input-group-text"><FaEnvelope /></span>
                <input
                  id="forgot-email"
                  type="email"
                  {...register('email')}
                  className="form-control"
                  placeholder="Enter your email"
                  autoComplete="email"
                  aria-invalid={errors.email ? 'true' : undefined}
                  aria-describedby={errors.email ? 'forgot-email-error' : undefined}
                />
              </div>
              {errors.email && <p id="forgot-email-error" className="text-danger">{errors.email.message}</p>}
            </div>
            <input type="submit" className="btn btn-login" value={isSubmitting ? 'Sending…' : 'Send reset link'} disabled={isSubmitting} />
          </form>
        )}
        <p className="dh-auth-switch">Remembered it? <Link to="/login">Log in</Link></p>
      </AuthLayout>
    </>
  );
};

export default ForgotPassword;
