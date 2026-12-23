import React, { useEffect, useState } from 'react';
import { FaKey, FaCircleCheck, FaLinkSlash } from 'react-icons/fa6';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import Swal from 'sweetalert2';
import { Link, useNavigate } from 'react-router-dom';
import NavBar from './NavBar';
import AuthLayout from '../common/AuthLayout';
import { api } from '../../config/api';
import { clearSession } from '../../config/auth';

// The same limits as registering and logging in.
const schema = yup.object().shape({
  password: yup.string().required('Choose a new password.').min(8, 'Use at least 8 characters.').max(20, 'Use at most 20 characters.'),
  confirm: yup
    .string()
    .required('Type the new password again.')
    .oneOf([yup.ref('password')], "The two passwords don't match."),
});

// The emailed link carries the token after the # (/reset-password#token=...),
// which browsers never send to any server.
const tokenFromLink = () => new URLSearchParams(window.location.hash.slice(1)).get('token') || '';

const ResetPassword = () => {
  const navigate = useNavigate();
  const [token] = useState(tokenFromLink);
  // 'form', 'done', or 'expired' when the link no longer works.
  const [stage, setStage] = useState(token ? 'form' : 'expired');
  const [problem, setProblem] = useState(token ? '' : "This link is incomplete. Open it from the email again, or ask for a new one.");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: yupResolver(schema) });

  // Keeps the token out of the address bar and the browser history.
  useEffect(() => {
    if (window.location.hash) navigate('/reset-password', { replace: true });
  }, [navigate]);

  const submit = async ({ password }) => {
    let response;
    try {
      response = await api.post('/api/reset-password', { token, password });
    } catch {
      response = null;
    }
    const message = response?.data?.message;
    if (response?.data?.code == 200) {
      // Every login from before the reset has stopped working, this
      // browser's included.
      clearSession();
      setStage('done');
      return;
    }
    if (message?.includes('reset link')) {
      setProblem(message);
      setStage('expired');
      return;
    }
    Swal.fire({ title: 'Reset password', text: message || 'The server could not be reached. Please try again.', icon: 'error' });
  };

  return (
    <>
      <NavBar />
      <AuthLayout
        visualTitle="A fresh start"
        visualText="Choose a new password and you're back to your saved homes and requests."
        title="Choose a new password"
        subtitle="Use 8 to 20 characters. Every device logged in to your account will be logged out."
      >
        {stage === 'done' && (
          <div className="dh-auth-done" role="status">
            <FaCircleCheck className="dh-auth-done-icon" aria-hidden="true" />
            <h2>Password changed</h2>
            <p>Your password has been changed. Log in with the new one.</p>
            <Link to="/login" className="btn btn-login">Log in</Link>
          </div>
        )}
        {stage === 'expired' && (
          <div className="dh-auth-done" role="alert">
            <FaLinkSlash className="dh-auth-done-icon is-problem" aria-hidden="true" />
            <h2>This link doesn't work</h2>
            <p>{problem}</p>
            <Link to="/forgot-password" className="btn btn-login">Ask for a new link</Link>
          </div>
        )}
        {stage === 'form' && (
          <form onSubmit={handleSubmit(submit)} noValidate>
            <div className="mb-3">
              <label className="form-label" htmlFor="reset-password">New password</label>
              <div className="input-group">
                <span className="input-group-text"><FaKey /></span>
                <input
                  id="reset-password"
                  type="password"
                  {...register('password')}
                  className="form-control"
                  placeholder="8 to 20 characters"
                  autoComplete="new-password"
                  aria-invalid={errors.password ? 'true' : undefined}
                  aria-describedby={errors.password ? 'reset-password-error' : undefined}
                />
              </div>
              {errors.password && <p id="reset-password-error" className="text-danger">{errors.password.message}</p>}
            </div>
            <div className="mb-4">
              <label className="form-label" htmlFor="reset-confirm">New password again</label>
              <div className="input-group">
                <span className="input-group-text"><FaKey /></span>
                <input
                  id="reset-confirm"
                  type="password"
                  {...register('confirm')}
                  className="form-control"
                  placeholder="Type it again"
                  autoComplete="new-password"
                  aria-invalid={errors.confirm ? 'true' : undefined}
                  aria-describedby={errors.confirm ? 'reset-confirm-error' : undefined}
                />
              </div>
              {errors.confirm && <p id="reset-confirm-error" className="text-danger">{errors.confirm.message}</p>}
            </div>
            <input type="submit" className="btn btn-login" value={isSubmitting ? 'Saving…' : 'Save new password'} disabled={isSubmitting} />
          </form>
        )}
        <p className="dh-auth-switch">Remembered it? <Link to="/login">Log in</Link></p>
      </AuthLayout>
    </>
  );
};

export default ResetPassword;
