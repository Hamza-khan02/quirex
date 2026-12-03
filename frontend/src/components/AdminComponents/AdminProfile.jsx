import React from 'react';
import NavBar from '../landingComponents/NavBar';
import ProfileForm from '../common/ProfileForm';
import PageHeader from '../common/PageHeader';

const AdminProfile = () => (
  <>
    <NavBar />
    <PageHeader eyebrow="Admin" title="Admin Profile" subtitle="Your name, contact details and password." />
    <ProfileForm />
  </>
);

export default AdminProfile;
