import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import Swal from 'sweetalert2';
import { FaUser, FaEnvelope, FaRegEnvelope } from 'react-icons/fa';
import { FaLocationDot } from 'react-icons/fa6';
import { LuPhoneCall } from 'react-icons/lu';
import NavBar from './NavBar';
import PageHeader from '../common/PageHeader';
import SocialLinks from '../common/SocialLinks';
import { formatPlace } from '../../config/property';
import { api } from '../../config/api';
import { getUser } from '../../config/auth';
import { SITE } from '../../config/site';

const schema = yup.object().shape({
  name: yup.string().trim().required().max(100),
  email: yup.string().trim().required().email(),
  message: yup.string().trim().required().min(10).max(2000),
});

const CONTACT_DETAILS = [
  { icon: <FaLocationDot />, label: 'Visit Us', value: SITE.address },
  { icon: <LuPhoneCall />, label: 'Call Us', value: SITE.phone, href: `tel:${SITE.phone.replace(/[^\d+]/g, '')}` },
  { icon: <FaRegEnvelope />, label: 'Email Us', value: SITE.email, href: `mailto:${SITE.email}` },
];

const ContactUs = () => {
  // Opened from a property page as /contact?property=<id>.
  const [searchParams] = useSearchParams();
  const propertyId = searchParams.get('property');
  const [property, setProperty] = useState(null);
  const user = getUser();

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: { name: user?.name ?? '', email: user?.email ?? '', message: '' },
  });

  useEffect(() => {
    if (!propertyId) {
      setProperty(null);
      return;
    }
    api.get(`/api/property/${propertyId}`).then((response) => {
      setProperty(response?.data?.code == 200 ? response.data.data : null);
    });
  }, [propertyId]);

  const handleSend = async (data) => {
    const response = await api.post('/api/contact', { ...data, propertyId: property?._id });
    if (response?.data?.code == 200) {
      Swal.fire({ title: 'Contact Us', text: response.data.message, icon: 'success' });
      reset({ name: data.name, email: data.email, message: '' });
    } else {
      Swal.fire({ title: 'Contact Us', text: response?.data?.message, icon: 'error' });
    }
  };

  return (
    <>
      <NavBar />
      <PageHeader
        eyebrow="Contact Us"
        title="Get in touch"
        subtitle="Have a question about a property or need help? Send us a message and our team will get back to you."
        align="center"
      />

      <section className="dh-container dh-overlap pb-5">
        <div className="row g-4">
          <div className="col-lg-5">
            <div className="dh-contact-panel">
              <h2>Talk to our team</h2>
              <p>Reach us the way that suits you best.</p>
              {CONTACT_DETAILS.map((item) => (
                <div key={item.label} className="dh-contact-item">
                  <span className="dh-icon dh-icon-sm" aria-hidden="true">{item.icon}</span>
                  <div>
                    <h3>{item.label}</h3>
                    {item.href ? <a href={item.href}>{item.value}</a> : <p>{item.value}</p>}
                  </div>
                </div>
              ))}
              <SocialLinks className="footer-social mt-4" />
            </div>
          </div>

          <div className="col-lg-7">
            <div className="form-box dh-form-card">
              <h2>Send a message</h2>
              <p className="featuredp mb-4">We read every message and reply by email.</p>
              {property && (
                <div className="alert alert-light">
                  Enquiry about: <b>{property.title}</b> ({formatPlace(property)})
                </div>
              )}
              <form onSubmit={handleSubmit(handleSend)}>
                <div className="row g-3">
                  <div className="col-md-6">
                    <label className="form-label" htmlFor="contact-name">Your Name</label>
                    <div className="input-group">
                      <span className="input-group-text"><FaUser /></span>
                      <input id="contact-name" type="text" {...register('name')} className="form-control" placeholder="Enter your name" />
                    </div>
                    {errors.name && <p className="text-danger">{errors.name.message}</p>}
                  </div>

                  <div className="col-md-6">
                    <label className="form-label" htmlFor="contact-email">Your Email</label>
                    <div className="input-group">
                      <span className="input-group-text"><FaEnvelope /></span>
                      <input id="contact-email" type="email" {...register('email')} className="form-control" placeholder="Enter your email" />
                    </div>
                    {errors.email && <p className="text-danger">{errors.email.message}</p>}
                  </div>

                  <div className="col-12">
                    <label className="form-label" htmlFor="contact-message">Message</label>
                    <textarea id="contact-message" rows="6" {...register('message')} className="form-control" placeholder="How can we help you?" />
                    {errors.message && <p className="text-danger">{errors.message.message}</p>}
                  </div>

                  <div className="col-12 mt-4">
                    <input type="submit" className="btn px-5 btn-login" value={isSubmitting ? 'Sending...' : 'Send Message'} disabled={isSubmitting} />
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      </section>
    </>
  );
};

export default ContactUs;
